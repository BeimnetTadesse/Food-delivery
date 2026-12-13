// shared/rateLimit.js — USER-scoped limiting, backed by Redis.
// The upstream repo limited per IP in memory. Behind a gateway every request
// shares one IP, and each replica keeps its own counter, so that limiter is both
// wrong and useless once containerised. Mount this AFTER verifyJwt.
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { getRedis } from "./redis.js";

// `max` applies to a signed-in user; `anonMax` to an address. Anonymous traffic
// is menu browsing, which is cached and cheap, and one address can stand for a
// whole campus or mobile network behind NAT - the very case section 2.2 of the
// proposal objects to - so its allowance is deliberately the larger of the two.
// This only works because each service sets "trust proxy": without it every
// request arrives wearing the gateway's address and the whole internet shares
// one bucket.
export const userRateLimiter = async ({ windowMs = 60_000, max = 120, anonMax = 600 } = {}) => {
  const client = await getRedis();
  return rateLimit({
    windowMs,
    limit: (req) => (req.userId ? max : anonMax),
    standardHeaders: true,
    legacyHeaders: false,
    // Signed-in callers are limited per user. Anonymous ones fall back to the
    // address, normalised by the library's helper so an IPv6 client cannot get
    // a fresh bucket for every address in its /56 block.
    keyGenerator: (req) => req.userId ?? ipKeyGenerator(req.ip),
    // k6 runs under a dedicated account; do not let the load test trip the limiter.
    skip: (req) => req.userId && req.userId === process.env.LOADTEST_USER_ID,
    store: new RedisStore({ sendCommand: (...args) => client.sendCommand(args) }),
  });
};
