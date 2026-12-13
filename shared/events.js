// shared/events.js — the one asynchronous seam in the system.
// order-payment publishes ORDER_OUT_FOR_DELIVERY; tracking-dispatch consumes it,
// runs scored dispatch, and publishes ASSIGNMENT_ACCEPTED back.
import { getRedis, getPubSubPair } from "./redis.js";
import logger from "./logger.js";

// order-payment publishes the first four; tracking-dispatch publishes the last
// and is the only service that touches a socket.
export const CHANNELS = {
  ORDER_PLACED: "order.placed",
  ORDER_STATUS_CHANGED: "order.status_changed",
  ORDER_OUT_FOR_DELIVERY: "order.out_for_delivery",
  ORDER_DELIVERED: "order.delivered",
  ASSIGNMENT_ACCEPTED: "assignment.accepted",
};

export const publish = async (channel, payload) => {
  const r = await getRedis();
  await r.publish(channel, JSON.stringify(payload));
  logger.info(`published ${channel}`);
};

export const subscribe = async (channel, handler) => {
  const { sub } = await getPubSubPair();
  await sub.subscribe(channel, async (raw) => {
    try {
      await handler(JSON.parse(raw));
    } catch (e) {
      logger.error(`handler failed for ${channel}: ${e.message}`);
    }
  });
  logger.info(`subscribed to ${channel}`);
};
