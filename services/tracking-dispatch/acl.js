// Who may join room order:<orderId>. This is the control behind the
// "zero unauthorized cross-order access" criterion in PMP 4.5.2.
//
// Fails CLOSED: any error, any unknown role, any unreachable service -> false.
import DeliveryAssignment from "./models/deliveryAssignment.model.js";
import { getRedis } from "../../shared/redis.js";
import { getOrderParties } from "./clients/orderClient.js";
import logger from "../../shared/logger.js";

const ACL_TTL = 60;

const parties = async (orderId) => {
  const r = await getRedis();
  const key = `acl:order:${orderId}`;
  const hit = await r.get(key);
  if (hit) return JSON.parse(hit);
  const fresh = await getOrderParties(orderId);
  await r.set(key, JSON.stringify(fresh), { EX: ACL_TTL });
  return fresh;
};

export const canViewOrder = async ({ userId, role, orderId }) => {
  if (!userId || !orderId) return false;
  try {
    if (role === "deliveryBoy") {
      // Local answer: the assignment lives in this service's own database.
      const a = await DeliveryAssignment.exists({ order: orderId, assignedTo: userId });
      return Boolean(a);
    }
    const { customerId, ownerIds = [] } = await parties(orderId);
    if (role === "user") return String(customerId) === String(userId);
    if (role === "owner") return ownerIds.map(String).includes(String(userId));
    return false;
  } catch (e) {
    logger.error(`canViewOrder failed order=${orderId}: ${e.message}`);
    return false;
  }
};

export const activeOrderIdsForRider = async (riderId) => {
  const rows = await DeliveryAssignment.find(
    { assignedTo: riderId, status: "Assigned" }, { order: 1 }).lean();
  return rows.map((r) => String(r.order));
};
