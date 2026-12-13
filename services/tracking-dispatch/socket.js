// services/tracking-dispatch/socket.js
//
// REPLACES the upstream backend/socket.js (kept as socket.legacy.js.REWRITE-ME
// for the report's before/after comparison — delete it before submission).
//
// Three rules, and the code follows from them:
//   1. The handshake verifies the JWT. There is no "identity" event; the client
//      never tells the server who it is.
//   2. A client joins room order:<orderId> only after the server confirms it is
//      that order's customer, that order's shop owner, or its assigned rider.
//   3. A rider's position goes only into the rooms of that rider's own active
//      orders. There is NO io.emit() anywhere in this file.
//
// Acceptance criterion (PMP 4.5.2): zero unauthorized cross-order access.
import jwt from "jsonwebtoken";
import cookie from "cookie";
import logger from "../../shared/logger.js";
import { upsertRiderPosition, shouldCheckpoint } from "../../shared/geo.js";
import { canViewOrder, activeOrderIdsForRider } from "./acl.js";
import { checkpointRiderPosition } from "./clients/userClient.js";

// `deps` is injected so the security rules can be exercised in a test without
// a database behind them (tests/security/socket-rules.test.js). Production
// callers pass nothing and get the real implementations.
export const socketHandler = (io, redis, deps = {}) => {
  const {
    canViewOrder: mayView = canViewOrder,
    activeOrderIdsForRider: activeOrders = activeOrderIdsForRider,
    checkpointRiderPosition: checkpoint = checkpointRiderPosition,
    upsertRiderPosition: upsert = upsertRiderPosition,
    shouldCheckpoint: dueForCheckpoint = shouldCheckpoint,
  } = deps;
  // ---- Rule 1: authenticate the handshake ------------------------------
  io.use((socket, next) => {
    try {
      const raw = cookie.parse(socket.handshake.headers.cookie || "").token;
      if (!raw) return next(new Error("unauthorized"));
      const { userId, role } = jwt.verify(raw, process.env.JWT_SECRET);
      socket.data.userId = userId;
      socket.data.role = role;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const { userId, role } = socket.data;
    socket.join(`user:${userId}`);
    logger.info(`socket connected user=${userId} role=${role}`);

    // ---- Rule 2: the SERVER decides room membership --------------------
    socket.on("subscribe:order", async (orderId, ack) => {
      const allowed = await mayView({ userId, role, orderId });
      if (!allowed) {
        logger.warn(`DENIED subscribe user=${userId} order=${orderId}`);
        return ack?.({ ok: false });
      }
      socket.join(`order:${orderId}`);
      ack?.({ ok: true });
    });

    socket.on("unsubscribe:order", (orderId) => socket.leave(`order:${orderId}`));

    // ---- Rule 3: rider id comes from the TOKEN, never the payload ------
    socket.on("location:update", async ({ latitude, longitude }) => {
      if (role !== "deliveryBoy") return;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

      await upsert(userId, longitude, latitude);
      if (await dueForCheckpoint(userId)) {
        await checkpoint(userId, longitude, latitude);
      }

      const orderIds = await activeOrders(userId);
      for (const id of orderIds) {
        io.to(`order:${id}`).emit("rider:location", {
          orderId: id, latitude, longitude, at: Date.now(),
        });
      }
    });

    socket.on("disconnect", () => logger.info(`socket closed user=${userId}`));
  });
};
