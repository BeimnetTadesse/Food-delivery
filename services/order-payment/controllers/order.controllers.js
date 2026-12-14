// order-payment service — cart, multi-restaurant order splitting, sandbox
// payment, delivery OTP. Owns orders_db.
//
// Three couplings to the old monolith were cut here:
//   CUT 1  Shop lookups -> clients/menuClient.js (one batched internal call)
//   CUT 2  socket emits -> Redis events; this service owns no socket server
//   CUT 3  rider dispatch -> publish ORDER_OUT_FOR_DELIVERY and move on
import Order from "../models/order.model.js";
import { placeOrderSchema } from "../validators.js";
import { randomInt } from "crypto";
import logger from "../../../shared/logger.js";
import { createPaymentOrder, fetchPayment, newTxRef, paymentProvider } from "../../../shared/payment.js";
import { sendOtp } from "../../../shared/notify.js";
import { getShops } from "../clients/menuClient.js";
import { getUsers } from "../clients/userClient.js";
import { hydrateOrders } from "../hydrate.js";
import {
  announceOrderPlaced, announceStatusChanged,
  announceOutForDelivery, announceDelivered,
} from "../events.js";


export const placeOrder = async (req, res) => {
    try {
        const validation = placeOrderSchema.safeParse(req.body);

        if (!validation.success) {
            const errorMsg = validation.error.issues?.[0]?.message || "Invalid Input Data";
            logger.warn(`Place Order Validation Failed: ${errorMsg}`);
            return res.status(400).json({ message: errorMsg });
        }

        const { cartItems, paymentMethod, deliveryAddress, totalAmount } = req.body

        // We want to organize cart items based on shopId.
        // Example: { shopId1: [item1, item2], shopId2: [item3, item4] }
        const groupItemsByShop = {}

        // Loop through all cart items
        // If a shopId is not already in groupItemsByShop, create a new array for it, Then push the item into that shopId's array
        cartItems.forEach(item => {
            const shopId = item.shop

            if (!groupItemsByShop[shopId]) {
                groupItemsByShop[shopId] = []
            }
            groupItemsByShop[shopId].push(item)
        })

        // CUT 1: one batched internal call for every shop in the cart, instead
        // of a Shop.findById per shop against a database this service no longer
        // owns. The owner id is then SNAPSHOT onto the shopOrder, so later
        // ownership checks need no network hop at all.
        const shopIds = Object.keys(groupItemsByShop)
        const shops = await getShops(shopIds)
        const shopById = new Map(shops.map((s) => [String(s._id), s]))

        const missing = shopIds.filter((id) => !shopById.has(String(id)))
        if (missing.length) {
            return res.status(400).json({ message: `Unknown shop in cart: ${missing[0]}` })
        }

        const shopOrders = shopIds.map((shopId) => {
            const shop = shopById.get(String(shopId))
            const items = groupItemsByShop[shopId]
            const subtotal = items.reduce(
                (sum, i) => sum + Number(i.price) * Number(i.quantity), 0)

            return {
                shop: shop._id,
                owner: shop.owner,
                shopName: shop.name,
                pickup: shop.location || null,
                subtotal,
                shopOrderItems: items.map((i) => ({
                    item: i.id,
                    price: i.price,
                    quantity: i.quantity,
                    name: i.name,
                    image: i.image ?? null
                }))
            }
        })

        // Payment through Online
        if (paymentMethod == "Online") {
            // Through the adapter, so this block is identical whether the
            // gateway is Chapa, Razorpay or the offline mock.
            const txRef = newTxRef()

            // The order exists before the gateway is called, unpaid. If the
            // customer abandons the Chapa page we still hold a record of what
            // they tried to buy, and `payment: false` keeps it out of the
            // kitchen until the money is confirmed.
            const newOrder = await Order.create({
                user: req.userId,
                paymentMethod,
                deliveryAddress,
                totalAmount,
                shopOrders,
                paymentOrderId: txRef,
                payment: false
            })

            // NOT PUBLIC_BASE_URL - that one is "/public", the prefix for served
            // images. The gateway needs an absolute address to send a browser back to.
            const base = process.env.APP_BASE_URL || "http://localhost"

            // The gateway wants a name and a phone number for the receipt.
            // /internal/users returns exactly that and no more - this service
            // has no access to email addresses, which is deliberate. The
            // address below is therefore synthetic but well-formed; a
            // production build would collect a real one at checkout so the
            // customer actually receives the receipt.
            let profile = {}
            try {
                const [u] = await getUsers([String(req.userId)])
                profile = u || {}
            } catch (e) {
                logger.warn(`Could not load profile for payment: ${e.message}`)
            }
            const parts = String(profile.fullName || "Forkly Customer").trim().split(/\s+/)

            let gateway
            try {
                gateway = await createPaymentOrder({
                    amount: totalAmount,
                    currency: "ETB",
                    txRef,
                    customer: {
                        email: `customer-${req.userId}@forkly.et`,
                        firstName: parts[0],
                        lastName: parts.slice(1).join(" ") || "Customer",
                        phone: profile.mobile || deliveryAddress?.mobile,
                    },
                    // Where the customer's browser returns once they have paid.
                    returnUrl: `${base}/payment-return?orderId=${newOrder._id}`,
                })
            } catch (err) {
                // A gateway outage must not strand the customer with an order
                // they cannot pay for and cannot see.
                logger.error(`Payment init failed for order ${newOrder._id}: ${err.message}`)
                await Order.deleteOne({ _id: newOrder._id })
                return res.status(502).json({
                    message: "Could not reach the payment provider. Try again, or choose cash on delivery.",
                })
            }

            logger.info(`Payment initialised via ${paymentProvider} for order ${newOrder._id}`)
            return res.status(200).json({
                orderId: newOrder._id,
                provider: paymentProvider,
                txRef,
                // Present for a redirect gateway such as Chapa; null for the
                // mock, which the client settles inline.
                checkoutUrl: gateway.checkoutUrl || null,
            })
        }

        // create new order
        const newOrder = await Order.create({
            user: req.userId,
            paymentMethod,
            deliveryAddress,
            totalAmount,
            shopOrders
        })

        // CUT 2: this service has no socket server and cannot read users_db.
        // It states the fact; tracking-dispatch delivers it into user:<ownerId>.
        await announceOrderPlaced(newOrder)

        logger.info(`Order Placed Successfully: ${newOrder._id} for User ${req.userId}`);
        return res.status(201).json({
            message: "Order Placed Successfully",
            newOrder: await hydrateOrders(newOrder),
        })

    } catch (error) {
        logger.error(`Place Order Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// ---------- Verify Online Payment ----------

export const verifyPayment = async (req, res) => {
    try {
        const { orderId } = req.body

        if (!orderId) {
            return res.status(400).json({ message: "Order ID is required" })
        }

        const order = await Order.findById(orderId)
        if (!order) {
            return res.status(404).json({ message: "Order not found" })
        }

        // Prevent double processing
        if (order.payment) {
            return res.status(400).json({ message: "Order is already paid" })
        }

        // Always ask the gateway, never trust what the browser came back with.
        // The reference was generated server-side when the order was created,
        // so a customer cannot verify someone else's payment by editing a URL.
        const reference = order.paymentOrderId
        if (!reference) {
            return res.status(400).json({ message: "This order has no payment reference" })
        }

        const payment = await fetchPayment(reference)
        if (!payment || payment.status !== "captured") {
            logger.warn(`Payment not captured for order ${orderId} (ref ${reference})`)
            return res.status(400).json({ message: "Payment not completed" })
        }

        // Update Order
        order.payment = true
        order.paymentId = payment.id || reference
        await order.save()

        await announceOrderPlaced(order)   // owners learn about it once it is paid

        logger.info(`Payment Verified Successfully for Order: ${orderId}`);
        return res.status(200).json(await hydrateOrders(order))

    } catch (error) {
        logger.error(`Verify Payment Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" });
    }
}


// ---------- Get My Orders (for both user and owner) ----------

export const getMyOrders = async (req, res) => {
    try {
        // CUT 2: the role comes from the JWT claim, so this service never
        // needs to read users_db to decide what to return.
        if (req.role === "user") {
            const orders = await Order.find({ user: req.userId })
                .sort({ createdAt: -1 })

            return res.status(200).json(await hydrateOrders(orders));
        }

        // If logged-in user is an owner -> fetch all orders that belong to his shops
        if (req.role === "owner") {
            const orders = await Order.find({ "shopOrders.owner": req.userId })
                .sort({ createdAt: -1 })

            // Keep only that part of the order which belongs to this owner’s shop(s)
            // toObject() first: reshaping into a plain literal while shopOrders is
            // still a Mongoose subdocument leaves a document behind that hydrate's
            // spread cannot read, which silently drops every field of every line item.
            const filteredOrders = orders.map((doc) => {
                const order = doc.toObject();
                return {
                    _id: order._id,
                    paymentMethod: order.paymentMethod,
                    user: order.user,
                    shopOrders: order.shopOrders.find(o => String(o.owner) === String(req.userId)),
                    createdAt: order.createdAt,
                    deliveryAddress: order.deliveryAddress,
                    payment: order.payment
                };
            })

            return res.status(200).json(await hydrateOrders(filteredOrders));
        }

        // other roles (e.g. deliveryBoy)
        return res.status(403).json({ message: "Access denied" }); 

    } catch (error) {
        logger.error(`Get My Orders Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// ---------- Update order status ----------

export const updateOrderStatus = async (req, res) => {
    try {
        const { orderId, shopId } = req.params
        const { status } = req.body

        const order = await Order.findById(orderId)
        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        // Find the specific shop order inside the order
        const shopOrder = order.shopOrders.find(o => String(o.shop) === String(shopId))
        if (!shopOrder) {
            return res.status(404).json({ message: "Shop order not found" })
        }

        // CUT 1: ownership is checked against the owner id snapshot taken at
        // checkout. No call to restaurant-menu, no read of menu_db.
        if (String(shopOrder.owner) !== String(req.userId)) {
            logger.warn(`Unauthorized status update: user ${req.userId} on shop ${shopId}`)
            return res.status(403).json({ message: "Unauthorized: you do not own this shop" })
        }

        const ALLOWED = ["Pending", "Preparing", "Out for Delivery", "Delivered"]
        if (!ALLOWED.includes(status)) {
            return res.status(400).json({ message: "Invalid status" })
        }

        shopOrder.status = status

        // CUT 3: the geo query, the DeliveryAssignment and the fan-out to riders
        // all moved to tracking-dispatch. This service states the fact and moves
        // on; dispatch happens asynchronously and reports back by event.
        if (status === "Out for Delivery" && !shopOrder.assignment) {
            await announceOutForDelivery({
                orderId: String(order._id),
                shopOrderId: String(shopOrder._id),
                shopId: String(shopOrder.shop),
                shopName: shopOrder.shopName,
                items: shopOrder.shopOrderItems,
                subtotal: shopOrder.subtotal,
                // Prefer the restaurant's own coordinates; fall back to the
                // delivery address when the owner has not set them.
                // Mongoose materialises a nested path as {} rather than null,
                // so test the coordinates, not the object.
                pickup: shopOrder.pickup?.coordinates?.length === 2
                    ? { lat: shopOrder.pickup.coordinates[1], lon: shopOrder.pickup.coordinates[0] }
                    : { lat: order.deliveryAddress.latitude, lon: order.deliveryAddress.longitude },
                dropoff: {
                    lat: order.deliveryAddress.latitude,
                    lon: order.deliveryAddress.longitude,
                    text: order.deliveryAddress.text,
                },
            })
        }

        // Save updated shopOrder and order
        await shopOrder.save()
        await order.save()

        // Get updated shop order after saving
        const updatedShopOrder = order.shopOrders.find(o => o.shop == shopId)

        // CUT 2: announce, do not emit. tracking-dispatch puts this into
        // room order:<id>, which only the customer, the owners of that order
        // and its assigned rider are in.
        await announceStatusChanged({
            orderId: String(order._id),
            shopId: String(shopOrder.shop),
            shopOrderId: String(shopOrder._id),
            status,
            customerId: String(order.user),
        })

        return res.status(200).json({
            shopOrder: updatedShopOrder,
            assignedDeliveryBoy: updatedShopOrder?.assignedDeliveryBoy || null,
            // Dispatch is asynchronous now: the rider list arrives on the socket
            // as assignment:offered / assignment:accepted, not in this response.
            availableBoys: [],
            assignment: updatedShopOrder?.assignment || null
        })

    } catch (error) {
        logger.error(`Update Order Status Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// ---------- get delivery assignment for a delivery boy ----------

export const getOrderById = async (req, res) => {
    try {
        const { orderId } = req.params

        const order = await Order.findById(orderId).lean()

        if (!order) {
            return res.status(404).json({ message: "Order not found" })
        }

        // Handle if User was deleted
        const orderUserId = order.user?._id?.toString();
        
        // Access Control Logic
        const isUser = orderUserId === req.userId;
        
        // Check if requester is an Owner of any shop in this order
        const isOwner = order.shopOrders?.some(so => so.owner?.toString() === req.userId);
        
        // Check if requester is an Assigned Delivery Boy for any shop in this order
        const isDeliveryBoy = order.shopOrders?.some(so => so.assignedDeliveryBoy?._id?.toString() === req.userId);

        if (!isUser && !isOwner && !isDeliveryBoy) {
            return res.status(403).json({ message: "Unauthorized to view this order" });
        }

        // Privacy Filtering:
        // - User see the full order.
        // - Owners/DeliveryBoys only see the specific shopOrders relevant to them.
        if (!isUser) {
            order.shopOrders = order.shopOrders.filter(so => {
                const belongsToOwner = so.owner?.toString() === req.userId;
                const assignedToBoy = so.assignedDeliveryBoy?._id?.toString() === req.userId;
                return belongsToOwner || assignedToBoy;
            });
        }

        return res.status(200).json(await hydrateOrders(order))

    } catch (error) {
        logger.error(`Order Tracking Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// ---------- Send Order Delivery Confirmation through otp ----------

export const sendDeliveryOTP = async (req, res) => {
    try {
        const { orderId, shopOrderId } = req.body

        if (!orderId || !shopOrderId) {
            return res.status(400).json({ message: "Order ID and Shop Order ID are required" })
        }

        const order = await Order.findById(orderId)
        if (!order) return res.status(404).json({ message: "Order not found" });

        const shopOrder = order.shopOrders.id(shopOrderId)
        if (!shopOrder) return res.status(404).json({ message: "ShopOrder not found" });

        // Check if requester is the assigned delivery boy
        if (shopOrder.assignedDeliveryBoy?.toString() !== req.userId) {
            return res.status(403).json({ message: "Unauthorized: only assigned delivery boy can send OTP" });
        }

        // Check if already delivered
        if (shopOrder.status === "Delivered") {
            return res.status(400).json({ message: "Order is already delivered" });
        }

        // Ensure order is in valid state for OTP
        if (!["Out for Delivery", "Assigned"].includes(shopOrder.status)) {
            return res.status(400).json({ message: "Order must be Out for Delivery to generate OTP" });
        }

        // Rate Limiting (1 Minute Cooldown)
        const fiveMinutes = 5 * 60 * 1000;
        const oneMinute = 60 * 1000;
        if (shopOrder.otpExpires && shopOrder.otpExpires > Date.now() + (fiveMinutes - oneMinute)) {
            const remainingTime = Math.ceil((shopOrder.otpExpires - (Date.now() + (fiveMinutes - oneMinute))) / 1000);
            return res.status(429).json({ message: `Please wait ${remainingTime} seconds before resending OTP` });
        }

        const otp = randomInt(100000, 999999).toString();

        shopOrder.deliveryOtp = otp
        shopOrder.otpExpires = Date.now() + fiveMinutes     // expire in 5 minutes

        await order.save()
        
        // CUT 2: the customer record lives in users_db. Ask user-auth for the
        // one field we need, then hand it to the notify adapter (console mode
        // by default, per PMP 1.3.2 "a local or simulated approach").
        const [customer] = await getUsers([String(order.user)])
        try {
            await sendOtp({
                to: customer?.mobile || String(order.user),
                otp,
                purpose: "delivery",
                name: customer?.fullName,
            })
        } catch (notifyError) {
            logger.error(`OTP delivery failed: ${notifyError.message}`);
            return res.status(500).json({ message: "OTP generated but could not be delivered." });
        }

        // The customer also sees it in their own tracking view.
        await announceStatusChanged({
            orderId: String(order._id),
            shopOrderId: String(shopOrder._id),
            status: shopOrder.status,
            customerId: String(order.user),
            otpIssued: true,
        })

        logger.info(`Delivery OTP issued for order ${orderId}`);
        return res.status(200).json({ message: `OTP sent to ${customer?.fullName || "the customer"}` })

    } catch (error) {
        logger.error(`Send Delivery OTP Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// ---------- Verify Delivery Confirmation OTP ----------

export const verifyDeliveryOTP = async (req, res) => {
    try {
        const { orderId, shopOrderId, otp } = req.body

        if (!orderId || !shopOrderId || !otp) {
            return res.status(400).json({ message: "Order ID, Shop Order ID, and OTP are required" })
        }

        const order = await Order.findById(orderId)
        
        if (!order) return res.status(404).json({ message: "Order not found" });

        const shopOrder = order.shopOrders.id(shopOrderId)
        if (!shopOrder) return res.status(404).json({ message: "ShopOrder not found" });

        // Check if requester is the assigned delivery boy
        if (shopOrder.assignedDeliveryBoy?.toString() !== req.userId) {
            return res.status(403).json({ message: "Unauthorized: only assigned delivery boy can verify OTP" });
        }

        // Check if already delivered
        if (shopOrder.status === "Delivered") {
             return res.status(400).json({ message: "Order is already delivered" });
        }

        // OTP Validation
        if (!shopOrder.deliveryOtp || !shopOrder.otpExpires) {
            return res.status(400).json({ message: "OTP not generated" });
        }
        if (shopOrder.deliveryOtp !== otp) {
            return res.status(400).json({ message: "Invalid OTP" });
        }
        if (shopOrder.otpExpires < Date.now()) {
            return res.status(400).json({ message: "OTP Expired" });
        }

        // Mark as Delivered and Clean up OTP fields
        shopOrder.status = "Delivered"
        shopOrder.deliveredAt = Date.now()
        shopOrder.deliveryOtp = undefined;
        shopOrder.otpExpires = undefined;

        await order.save()

        // The rider's assignment is closed by tracking-dispatch when it sees
        // this event; this service does not touch tracking_db.
        await announceDelivered({
            orderId: String(order._id),
            shopOrderId: String(shopOrder._id),
            shopId: String(shopOrder.shop),
            riderId: String(shopOrder.assignedDeliveryBoy),
            customerId: String(order.user),
            ownerId: String(shopOrder.owner),
            subtotal: shopOrder.subtotal,
            deliveredAt: shopOrder.deliveredAt,
        })


        logger.info(`Order ${orderId} Marked as Delivered by ${req.userId}`);
        return res.status(200).json({ message: "Order Delivered Successfully" })

    } catch (error) {
        logger.error(`Verify Delivery OTP Error: ${error.message}`);
        return res.status(500).json({ message: error.message || "Internal Server Error" })
    }
}


// Today Delivery Records for Delivery boy
