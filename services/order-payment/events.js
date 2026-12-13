// services/order-payment/events.js — this service states facts, it does not
// deliver them. tracking-dispatch owns every socket in the system.
import { CHANNELS, subscribe, publish } from "../../shared/events.js";
import Order from "./models/order.model.js";
import logger from "../../shared/logger.js";

export const announceOrderPlaced = (order) =>
  publish(CHANNELS.ORDER_PLACED, {
    orderId: String(order._id),
    customerId: String(order.user),
    paymentMethod: order.paymentMethod,
    payment: order.payment,
    deliveryAddress: order.deliveryAddress,
    createdAt: order.createdAt,
    shopOrders: order.shopOrders.map((so) => ({
      shopOrderId: String(so._id),
      shopId: String(so.shop),
      ownerId: String(so.owner),
      shopName: so.shopName,
      subtotal: so.subtotal,
      items: so.shopOrderItems,
      status: so.status,
    })),
  });

export const announceStatusChanged = (payload) =>
  publish(CHANNELS.ORDER_STATUS_CHANGED, payload);

export const announceOutForDelivery = (payload) =>
  publish(CHANNELS.ORDER_OUT_FOR_DELIVERY, payload);

export const announceDelivered = (payload) =>
  publish(CHANNELS.ORDER_DELIVERED, payload);

// The only thing this service listens for: a rider accepted an offer.
export const registerEventHandlers = async () => {
  await subscribe(CHANNELS.ASSIGNMENT_ACCEPTED,
    async ({ orderId, shopOrderId, riderId, assignmentId }) => {
      const order = await Order.findById(orderId);
      if (!order) return;
      const shopOrder = order.shopOrders.id(shopOrderId);
      if (!shopOrder) return;
      shopOrder.assignedDeliveryBoy = riderId;
      shopOrder.assignment = assignmentId;
      await order.save();
      logger.info(`order=${orderId} assigned rider=${riderId}`);
    });
};
