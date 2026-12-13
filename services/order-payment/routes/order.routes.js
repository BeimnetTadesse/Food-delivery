import express from "express";
import { verifyJwt, requireRole } from "../../../shared/auth.js";
import { placeOrder, verifyPayment, getMyOrders, getOrderById,
         updateOrderStatus, sendDeliveryOTP, verifyDeliveryOTP }
  from "../controllers/order.controllers.js";

const orderRouter = express.Router();

orderRouter.post("/place-order", verifyJwt, requireRole("user"), placeOrder);
orderRouter.post("/verify-payment", verifyJwt, requireRole("user"), verifyPayment);
orderRouter.get("/my-orders", verifyJwt, getMyOrders);
orderRouter.get("/get-order-by-id/:orderId", verifyJwt, getOrderById);

orderRouter.post("/update-status/:orderId/:shopId", verifyJwt, requireRole("owner"), updateOrderStatus);

orderRouter.post("/send-delivery-otp", verifyJwt, requireRole("deliveryBoy"), sendDeliveryOTP);
orderRouter.post("/verify-delivery-otp", verifyJwt, requireRole("deliveryBoy"), verifyDeliveryOTP);

// The four rider-assignment endpoints moved to tracking-dispatch:
//   /api/track/assignments, /accept, /current-order, /today-deliveries
export default orderRouter;
