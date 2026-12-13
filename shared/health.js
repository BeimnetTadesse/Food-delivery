// shared/health.js — GET /health on every service. Used by Docker healthchecks
// and by the panel demo (`docker compose ps` all healthy).
import mongoose from "mongoose";
import { getRedis } from "./redis.js";

export const healthRoute = (serviceName) => async (_req, res) => {
  const mongo = mongoose.connection.readyState === 1 ? "up" : "down";
  let redis = "down";
  try {
    const r = await getRedis();
    redis = (await r.ping()) === "PONG" ? "up" : "down";
  } catch { /* stays down */ }
  const ok = mongo === "up" && redis === "up";
  res.status(ok ? 200 : 503).json({
    status: ok ? "ok" : "degraded",
    service: serviceName,
    instance: process.env.HOSTNAME,   // shows WHICH replica answered
    mongo,
    redis,
    uptimeSeconds: Math.round(process.uptime()),
  });
};
