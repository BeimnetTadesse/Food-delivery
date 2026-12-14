// Scored rider dispatch (PMP Objective 6: "ranked by travel time and active
// order count"). The upstream broadcast to every free rider within 5 km and the
// fastest tap won; this ranks them and offers in waves.
import DeliveryAssignment from "./models/deliveryAssignment.model.js";
import { ridersWithin } from "../../shared/geo.js";
import { travelTimesToPickup } from "./osrm.js";
import logger from "../../shared/logger.js";

export const WAVE_SIZE = 3;
export const WAVE_TIMEOUT_MS = 20_000;
export const MAX_ACTIVE_PER_RIDER = 2;
export const SEARCH_RADIUS_KM = 5;
// Hand-tuned: one extra active order is worth about five minutes of driving.
// Recorded as a judgement call in ADR-005 rather than presented as derived.
export const LOAD_PENALTY_SECONDS = 300;

// How many deliveries each of these riders already has in flight.
export const activeLoadFor = async (riderIds) => {
  const rows = await DeliveryAssignment.aggregate([
    { $match: { assignedTo: { $in: riderIds }, status: "Assigned" } },
    { $group: { _id: "$assignedTo", n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
};

// `deps` is injected only by the unit tests; production passes nothing.
export const rankCandidates = async (pickup, deps = {}) => {
  const { loadFor = activeLoadFor, travelTimes = travelTimesToPickup } = deps;

  const near = await ridersWithin(pickup.lon, pickup.lat, SEARCH_RADIUS_KM);
  if (!near.length) return [];

  const load = await loadFor(near.map((n) => n.member));

  const free = near
    .filter((n) => (load.get(n.member) ?? 0) < MAX_ACTIVE_PER_RIDER)
    .slice(0, 10)                      // cap the OSRM table call
    .map((n) => ({
      riderId: n.member,
      lon: Number(n.coordinates.longitude),
      lat: Number(n.coordinates.latitude),
      activeOrders: load.get(n.member) ?? 0,
    }));
  if (!free.length) return [];

  const times = await travelTimes(free, pickup);

  return free
    .map((rider, i) => {
      const travelTimeSeconds = Math.round(times[i] ?? 9999);
      return {
        ...rider,
        travelTimeSeconds,
        score: travelTimeSeconds + LOAD_PENALTY_SECONDS * rider.activeOrders,
      };
    })
    .sort((a, b) => a.score - b.score);
};

const offerWave = async (io, assignment, ranked, wave) => {
  const slice = ranked.slice(wave * WAVE_SIZE, (wave + 1) * WAVE_SIZE);
  if (!slice.length) return false;

  assignment.wave = wave;
  assignment.broadcastedTo = slice.map((c) => c.riderId);
  await assignment.save();

  for (const c of slice) {
    io.to(`user:${c.riderId}`).emit("assignment:offered", {
      assignmentId: String(assignment._id),
      orderId: String(assignment.order),
      shopName: assignment.shopName,
      subtotal: assignment.subtotal,
      items: assignment.items,
      pickup: assignment.pickup,
      dropoff: assignment.dropoff,
      etaToPickupSeconds: c.travelTimeSeconds,
      expiresInMs: WAVE_TIMEOUT_MS,
    });
  }
  logger.info(`order=${assignment.order} wave ${wave}: offered to ${slice.length} riders`);
  return true;
};

// Falls back to the upstream behaviour — offer to everyone in range — rather
// than dead-ending, so a thin rider pool never breaks the demo.
const broadcastToAll = async (io, assignment, ranked) => {
  assignment.broadcastedTo = ranked.map((c) => c.riderId);
  assignment.wave = -1;
  await assignment.save();
  for (const c of ranked) {
    io.to(`user:${c.riderId}`).emit("assignment:offered", {
      assignmentId: String(assignment._id),
      orderId: String(assignment.order),
      shopName: assignment.shopName,
      subtotal: assignment.subtotal,
      items: assignment.items,
      pickup: assignment.pickup,
      dropoff: assignment.dropoff,
      lastCall: true,
    });
  }
  logger.warn(`order=${assignment.order} fell through to a full broadcast`);
};

const scheduleNextWave = (io, assignmentId, ranked, wave) => {
  setTimeout(async () => {
    const fresh = await DeliveryAssignment.findById(assignmentId);
    if (!fresh || fresh.status !== "BroadCasted") return;   // someone accepted
    const offered = await offerWave(io, fresh, ranked, wave + 1);
    if (offered) scheduleNextWave(io, assignmentId, ranked, wave + 1);
    else await broadcastToAll(io, fresh, ranked);
  }, WAVE_TIMEOUT_MS).unref?.();
};

export const dispatchOrder = async (io, evt) => {
  const { orderId, shopOrderId, shopId, shopName, subtotal, items, pickup, dropoff } = evt;

  // shopOrderId is uniquely indexed, so a duplicated event cannot create a
  // second assignment for the same shop order.
  const existing = await DeliveryAssignment.findOne({ shopOrderId });
  if (existing) {
    // A dispatch that found nobody still writes an assignment, with an empty
    // candidate list and nobody offered. Returning here on the next attempt
    // stranded the order permanently: the restaurant could re-send it forever
    // and this guard would swallow every attempt. If nothing was ever offered
    // and nobody has accepted, rank again instead - riders come online, and
    // the second attempt is usually the one that finds them.
    const neverOffered =
      existing.status === "BroadCasted" && !existing.broadcastedTo?.length;

    if (!neverOffered) {
      logger.info(`order=${orderId} already dispatched, ignoring duplicate event`);
      return existing;
    }

    const retryRanked = await rankCandidates(pickup);
    if (!retryRanked.length) {
      logger.warn(`order=${orderId}: still no rider within ${SEARCH_RADIUS_KM} km`);
      return existing;
    }

    existing.ranked = retryRanked.map(({ riderId, travelTimeSeconds, activeOrders, score }) =>
      ({ riderId, travelTimeSeconds, activeOrders, score }));
    await existing.save();
    await offerWave(io, existing, retryRanked, 0);
    scheduleNextWave(io, existing._id, retryRanked, 0);
    logger.info(`order=${orderId} re-dispatched: ${retryRanked.length} rider(s) now in range`);
    return existing;
  }

  const ranked = await rankCandidates(pickup);

  const assignment = await DeliveryAssignment.create({
    order: orderId, shop: shopId, shopOrderId,
    shopName, subtotal, items, pickup, dropoff,
    status: "BroadCasted",
    ranked: ranked.map(({ riderId, travelTimeSeconds, activeOrders, score }) =>
      ({ riderId, travelTimeSeconds, activeOrders, score })),
  });

  if (!ranked.length) {
    logger.warn(`order=${orderId}: no rider within ${SEARCH_RADIUS_KM} km`);
    return assignment;
  }

  await offerWave(io, assignment, ranked, 0);
  scheduleNextWave(io, assignment._id, ranked, 0);
  logger.info(`order=${orderId} best score ${Math.round(ranked[0].score)}s ` +
              `(${ranked[0].travelTimeSeconds}s drive, ${ranked[0].activeOrders} active)`);
  return assignment;
};
