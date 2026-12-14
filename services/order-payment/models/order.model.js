import mongoose from "mongoose"


// --------------- Shop Order Items Schema ---------------
const shopOrderItemSchema = new mongoose.Schema({
    item: {
        type: mongoose.Schema.Types.ObjectId,   // lives in menu_db, no ref
        required: true
    },
    // Snapshotted at checkout. An order is a record of what was bought at the
    // price charged, so it must not change when the menu later does — and this
    // service cannot read menu_db to re-fetch it anyway. (ADR-001)
    name: String,
    image: String,
    price: Number,
    quantity: Number

}, { timestamps: true })


//  ---------------- Shop Order Schema --------------
const shopOrderSchema = new mongoose.Schema({
    shop: {
        type: mongoose.Schema.Types.ObjectId,   // lives in menu_db, no ref
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        // NOTE: no `ref` — the User document lives in users_db, which this
        // service does not open. Snapshotted at checkout so that ownership
        // checks need no network hop. (ADR-001)
    },
    // Snapshots taken from restaurant-menu at checkout, so the order stays
    // readable even if the shop is later renamed or deleted.
    shopName: String,
    pickup: {
        type: { type: String, enum: ["Point"] },
        coordinates: [Number],
    },
    subtotal: Number,
    shopOrderItems: [shopOrderItemSchema],
    status: {
        type: String,
        enum: ["Pending", "Preparing", "Out for Delivery", "Delivered"],
        default: "Pending"
    },
    assignment: {
        type: mongoose.Schema.Types.ObjectId,   // lives in tracking_db, no ref
        default: null
    },
    assignedDeliveryBoy: {
        type: mongoose.Schema.Types.ObjectId,   // lives in users_db, no ref
    },
    deliveryOtp: {
        type: String,
        default: null
    },
    otpExpires: {
        type: Date,
        default: null
    },
    deliveredAt: {
        type: Date,
        default: null
    }

}, { timestamps: true })


// ---------------- Order Schema -----------------
const orderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,   // lives in users_db, no ref
    },
    paymentMethod: {
        type: String,
        enum: ["COD", "Online"],
        required: true
    },
    deliveryAddress: {
        text: String,
        latitude: Number,
        longitude: Number
    },
    totalAmount: {
        type: Number
    },
    shopOrders: [shopOrderSchema],
    payment: {
        type: Boolean,
        default: false
    },
    // The reference WE generate and the gateway echoes back. Named for the
    // role it plays, not for one vendor: Chapa calls it tx_ref, Razorpay
    // calls it an order id, and the service does not care which.
    paymentOrderId: {
        type: String,
        default: ""
    },
    // What the gateway reports once the money has actually moved.
    paymentId: {
        type: String,
        default: ""
    }

}, { timestamps: true })


orderSchema.index({ user: 1 })
orderSchema.index({ "shopOrders.owner": 1 })
orderSchema.index({ "shopOrders.assignedDeliveryBoy": 1 })
orderSchema.index({ createdAt: -1 })

const Order = mongoose.model("Order", orderSchema)
export default Order