// shared/geo.js — Redis geospatial rider index + throttled Mongo checkpoint.
import { getRedis } from "./redis.js";

export const RIDERS_KEY = "riders:live";

export const upsertRiderPosition = async (riderId, longitude, latitude) => {
  const r = await getRedis();
  await r.geoAdd(RIDERS_KEY, { longitude, latitude, member: String(riderId) });
};

// Current position of one rider, straight out of the geospatial index.
export const getRiderPosition = async (riderId) => {
  const r = await getRedis();
  const [pos] = await r.geoPos(RIDERS_KEY, String(riderId));
  if (!pos) return null;
  return { lat: Number(pos.latitude), lon: Number(pos.longitude) };
};

export const ridersWithin = async (longitude, latitude, km = 5) => {
  const r = await getRedis();
  return r.geoSearchWith(
    RIDERS_KEY,
    { longitude, latitude },
    { radius: km, unit: "km" },
    ["WITHCOORD", "WITHDIST"],
    { SORT: "ASC" }
  );
};

// Returns true at most once every `everySeconds` per rider. Used to decide
// whether to write the durable MongoDB checkpoint on this ping.
export const shouldCheckpoint = async (riderId, everySeconds = 15) => {
  const r = await getRedis();
  const set = await r.set(`ckpt:${riderId}`, "1", { NX: true, EX: everySeconds });
  return set === "OK";
};

// Redis pub/sub delivers every message to EVERY subscriber, so with two
// replicas of a service both run the same handler for the same event. For a
// read that is harmless; for dispatch it means ranking twice and offering the
// same delivery to the same riders twice. The first replica to set this key
// wins and handles the event; the other sees it taken and stands down.
export const claimOnce = async (key, holdSeconds = 30) => {
  const r = await getRedis();
  const set = await r.set(`once:${key}`, "1", { NX: true, EX: holdSeconds });
  return set === "OK";
};

export const haversineMeters = (a, b) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
};
