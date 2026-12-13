// shared/redis.js — one shared client per process, plus duplicates for pub/sub.
import { createClient } from "redis";
import logger from "./logger.js";

let client;

export const getRedis = async () => {
  if (client) return client;
  client = createClient({ url: process.env.REDIS_URL || "redis://redis:6379" });
  client.on("error", (e) => logger.error(`Redis error: ${e.message}`));
  await client.connect();
  logger.info("Redis connected");
  return client;
};

// Socket.IO adapter and the order<->tracking event bus both need their own
// connections: a subscribing client cannot run normal commands.
export const getPubSubPair = async () => {
  const base = await getRedis();
  const pub = base.duplicate();
  const sub = base.duplicate();
  await Promise.all([pub.connect(), sub.connect()]);
  return { pub, sub };
};

// ---- cache-aside helper (Phase 2: menu caching) ----
export const cacheAside = async (key, ttlSeconds, loader) => {
  const r = await getRedis();
  const hit = await r.get(key);
  if (hit) return JSON.parse(hit);
  const fresh = await loader();
  await r.set(key, JSON.stringify(fresh), { EX: ttlSeconds });
  return fresh;
};

export const invalidate = async (...keys) => {
  const r = await getRedis();
  if (keys.length) await r.del(keys);
};
