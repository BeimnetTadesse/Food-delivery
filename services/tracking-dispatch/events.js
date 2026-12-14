// tracking-dispatch is the ONLY service with a socket server, so every
// real-time message in the system is delivered from here. Other services
// publish facts; this file turns them into room emits.
import { CHANNELS, subscribe, publish } from "../../shared/events.js";
import DeliveryAssignment from "./models/deliveryAssignment.model.js";
import { dispatchOrder } from "./dispatch.js";
import { getRedis } from "../../shared/redis.js";
import { claimOnce } from "../../shared/geo.js";
import logger from "../../shared/logger.js";

export const announceAccepted = (payload) =>
  publish(CHANNELS.ASSIGNMENT_ACCEPTED, payload);

export const registerEventHandlers = async (io) => {
  // A new order: each owner hears about their own shop order, in their own
  // room. No broadcast, and no owner sees another owner's half of the order.
  await subscribe(CHANNELS.ORDER_PLACED, async (evt) => {
    for (const so of evt.shopOrders) {
      io.to(`user:${so.ownerId}`).emit("order:new", {
        _id: evt.orderId,
        paymentMethod: evt.paymentMethod,
        payment: evt.payment,
        deliveryAddress: evt.deliveryAddress,
        createdAt: evt.createdAt,
        shopOrders: so,
      });
    }
  });

  // Status change: into the order's room, which only its parties are in.
  await subscribe(CHANNELS.ORDER_STATUS_CHANGED, async (evt) => {
    io.to(`order:${evt.orderId}`).emit("order:status", evt);
    io.to(`user:${evt.customerId}`).emit("order:status", evt);
  });

  // Out for delivery: run the scored dispatch, on one replica only.
  await subscribe(CHANNELS.ORDER_OUT_FOR_DELIVERY, async (evt) => {
    if (!(await claimOnce(`dispatch:${evt.shopOrderId}`))) {
      logger.info(`order=${evt.orderId} dispatch claimed by the other replica`);
      return;
    }
    logger.info(`dispatching order=${evt.orderId}`);
    await dispatchOrder(io, evt);
  });

  // Delivered: close the assignment locally and stop tracking the rider for
  // this order, so the room goes quiet the moment the handoff is confirmed.
  await subscribe(CHANNELS.ORDER_DELIVERED, async (evt) => {
    await DeliveryAssignment.findOneAndUpdate(
      { shopOrderId: evt.shopOrderId },
      { $set: { status: "Completed", completedAt: evt.deliveredAt || new Date(),
                subtotal: evt.subtotal } }
    );
    io.to(`order:${evt.orderId}`).emit("order:delivered", evt);

    // The room has served its purpose: everyone leaves, and no further
    // position update can reach it. Location access is scoped to the window
    // in which it is needed (ADR-004).
    const sockets = await io.in(`order:${evt.orderId}`).fetchSockets();
    for (const s of sockets) s.leave(`order:${evt.orderId}`);

    const r = await getRedis();
    await r.del(`acl:order:${evt.orderId}`);
    logger.info(`order=${evt.orderId} delivered, room closed`);
  });
};
