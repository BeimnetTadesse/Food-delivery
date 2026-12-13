// Rider-facing endpoints. Every one of them answers from tracking_db plus, at
// most, one internal call — never a direct read of another service's database.
import DeliveryAssignment from "../models/deliveryAssignment.model.js";
import { getOrderSummary } from "../clients/orderClient.js";
import { getUsers } from "../clients/userClient.js";
import { routeBetween } from "../osrm.js";
import { announceAccepted } from "../events.js";
import { canViewOrder } from "../acl.js";
import logger from "../../../shared/logger.js";

// GET /api/track/assignments — open offers for this rider
export const getAssignments = async (req, res) => {
  try {
    const rows = await DeliveryAssignment.find({
      broadcastedTo: req.userId,
      status: "BroadCasted",
    }).sort({ createdAt: -1 }).lean();

    res.json(rows.map((a) => ({
      assignmentId: a._id,
      orderId: a.order,
      shopName: a.shopName,
      subtotal: a.subtotal,
      items: a.items,
      pickup: a.pickup,
      deliveryAddress: a.dropoff,
    })));
  } catch (e) {
    logger.error(`getAssignments: ${e.message}`);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// POST /api/track/assignments/:assignmentId/accept
export const acceptAssignment = async (req, res) => {
  try {
    const { assignmentId } = req.params;

    const busy = await DeliveryAssignment.countDocuments({
      assignedTo: req.userId, status: "Assigned",
    });
    if (busy >= 2) {
      return res.status(400).json({ message: "You already have two active deliveries." });
    }

    // One atomic claim. Two riders tapping at the same moment: exactly one wins,
    // because the filter requires the row to still be BroadCasted.
    const assignment = await DeliveryAssignment.findOneAndUpdate(
      { _id: assignmentId, status: "BroadCasted", broadcastedTo: req.userId },
      { $set: { assignedTo: req.userId, status: "Assigned", acceptedAt: new Date() } },
      { new: true }
    );
    if (!assignment) {
      return res.status(409).json({ message: "Already taken, or not offered to you." });
    }

    // Tell order-payment to record the rider on the shop order.
    await announceAccepted({
      orderId: String(assignment.order),
      shopOrderId: String(assignment.shopOrderId),
      riderId: String(req.userId),
      assignmentId: String(assignment._id),
    });

    // Everyone watching this order sees the rider appear.
    const io = req.app.get("io");
    const [rider] = await getUsers([String(req.userId)]);
    io?.to(`order:${assignment.order}`).emit("assignment:accepted", {
      orderId: String(assignment.order),
      rider: { id: req.userId, fullName: rider?.fullName, mobile: rider?.mobile },
    });

    logger.info(`assignment=${assignmentId} accepted by rider=${req.userId}`);
    res.json({ message: "Delivery assignment accepted.", assignmentId: assignment._id });
  } catch (e) {
    logger.error(`acceptAssignment: ${e.message}`);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// GET /api/track/current-order — what this rider is delivering right now
export const getCurrentOrder = async (req, res) => {
  try {
    const assignment = await DeliveryAssignment.findOne({
      assignedTo: req.userId, status: "Assigned",
    }).sort({ acceptedAt: -1 }).lean();

    if (!assignment) return res.json(null);

    // One call for the order, one for the customer's name and phone. Neither
    // is a read of another service's database.
    const summary = await getOrderSummary(String(assignment.order)).catch(() => null);
    const [customer] = summary?.customerId
      ? await getUsers([summary.customerId]).catch(() => [])
      : [];

    const shopOrder = summary?.shopOrders?.find(
      (so) => String(so.shopOrderId) === String(assignment.shopOrderId));

    res.json({
      _id: String(assignment.order),
      assignmentId: assignment._id,

      // Named to match what the rider screen reads.
      shopOrder: {
        _id: assignment.shopOrderId,
        shopName: assignment.shopName,
        subtotal: shopOrder?.subtotal ?? assignment.subtotal,
        shopOrderItems: shopOrder?.items ?? assignment.items ?? [],
        status: shopOrder?.status ?? "Out for Delivery",
      },

      user: {
        _id: summary?.customerId ?? null,
        fullName: customer?.fullName ?? "Customer",
        mobile: customer?.mobile ?? "",
      },

      deliveryAddress: {
        text: assignment.dropoff?.text ?? summary?.deliveryAddress?.text ?? "",
        latitude: assignment.dropoff?.lat,
        longitude: assignment.dropoff?.lon,
      },

      customerLocation: { lat: assignment.dropoff?.lat, lon: assignment.dropoff?.lon },
      pickupLocation: assignment.pickup,
      paymentMethod: summary?.paymentMethod ?? "COD",
      status: shopOrder?.status ?? "Out for Delivery",
    });
  } catch (e) {
    logger.error(`getCurrentOrder: ${e.message}`);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// GET /api/track/today-deliveries — answered entirely from tracking_db,
// because ORDER_DELIVERED snapshots the subtotal onto the assignment.
export const getTodayDeliveries = async (req, res) => {
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const rows = await DeliveryAssignment.find({
      assignedTo: req.userId,
      status: "Completed",
      completedAt: { $gte: startOfDay },
    }, { completedAt: 1, subtotal: 1, shopName: 1 }).lean();

    const byHour = {};
    for (const r of rows) {
      const h = new Date(r.completedAt).getHours();
      byHour[h] = byHour[h] || { hour: h, count: 0, earnings: 0 };
      byHour[h].count += 1;
      byHour[h].earnings += r.subtotal || 0;
    }

    res.json({
      deliveries: rows.length,
      earnings: rows.reduce((s, r) => s + (r.subtotal || 0), 0),
      byHour: Object.values(byHour).sort((a, b) => a.hour - b.hour),
    });
  } catch (e) {
    logger.error(`getTodayDeliveries: ${e.message}`);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// GET /api/track/route/:orderId — road geometry and ETA for the customer's map.
// Behind the same ACL as the socket room: no order, no route.
export const getRoute = async (req, res) => {
  try {
    const { orderId } = req.params;
    const allowed = await canViewOrder({ userId: req.userId, role: req.role, orderId });
    if (!allowed) return res.status(403).json({ message: "Forbidden" });

    const assignment = await DeliveryAssignment.findOne({ order: orderId }).lean();
    if (!assignment?.assignedTo) return res.json(null);

    const { getRiderPosition } = await import("../../../shared/geo.js");
    const from = await getRiderPosition(String(assignment.assignedTo));
    if (!from) return res.json(null);

    const route = await routeBetween(from, {
      lat: assignment.dropoff.lat, lon: assignment.dropoff.lon,
    });
    res.json(route);
  } catch (e) {
    logger.error(`getRoute: ${e.message}`);
    res.status(500).json({ message: "Internal Server Error" });
  }
};
