import express from "express";
import { internalOnly } from "../../../shared/auth.js";
import Order from "../models/order.model.js";

const internalRouter = express.Router();
internalRouter.use(internalOnly);

// Used by tracking-dispatch's ACL to decide who may join room order:<id>.
internalRouter.get("/orders/:orderId/parties", async (req, res) => {
  const order = await Order.findById(req.params.orderId,
    { user: 1, "shopOrders.owner": 1 }).lean();
  if (!order) return res.status(404).json({ message: "not found" });
  res.json({
    customerId: String(order.user),
    ownerIds: (order.shopOrders || []).map((s) => String(s.owner)),
  });
});

// Everything tracking-dispatch needs for the rider's current-order screen,
// in one call, with no customer email or payment identifiers in it.
internalRouter.get("/orders/:orderId/summary", async (req, res) => {
  const order = await Order.findById(req.params.orderId).lean();
  if (!order) return res.status(404).json({ message: "not found" });
  res.json({
    orderId: String(order._id),
    customerId: String(order.user),
    deliveryAddress: order.deliveryAddress,
    paymentMethod: order.paymentMethod,
    paid: order.payment,
    shopOrders: (order.shopOrders || []).map((so) => ({
      shopOrderId: String(so._id),
      shopId: String(so.shop),
      shopName: so.shopName,
      status: so.status,
      subtotal: so.subtotal,
      items: so.shopOrderItems,
    })),
  });
});

// TEST MODE ONLY. Enabled solely when NOTIFY_PROVIDER=console, i.e. when the
// one-time code is already being written to the service log anyway (ADR-006).
// With a real notification provider configured this route does not exist, so
// it cannot leak a live code. Still behind the internal key, still unrouted by
// the gateway. It exists so the end-to-end test can complete the handoff.
internalRouter.get("/orders/:orderId/otp", async (req, res) => {
  if ((process.env.NOTIFY_PROVIDER || "console") !== "console") {
    return res.status(404).json({ message: "not found" });
  }
  const order = await Order.findById(req.params.orderId).lean();
  const so = (order?.shopOrders ?? []).find((x) => x.deliveryOtp);
  if (!so) return res.status(404).json({ message: "no active code" });
  res.json({ shopOrderId: String(so._id), otp: so.deliveryOtp, expiresAt: so.otpExpires });
});

export default internalRouter;
