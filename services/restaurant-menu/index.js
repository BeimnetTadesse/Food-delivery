import express from "express";
import dotenv from "dotenv";
dotenv.config();
import cookieParser from "cookie-parser";
import helmet from "helmet";
import morgan from "morgan";

import connectDB from "../../shared/db.js";
import logger from "../../shared/logger.js";
import { healthRoute } from "../../shared/health.js";
import { userRateLimiter } from "../../shared/rateLimit.js";
import { getRedis } from "../../shared/redis.js";
import shopRouter from "./routes/shop.routes.js";
import itemRouter from "./routes/item.routes.js";
import internalRouter from "./routes/internal.routes.js";

const SERVICE = "restaurant-menu";
const PORT = process.env.PORT || 4002;

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(helmet());
// Health checks run every few seconds in six containers and drowned the
// application log: a 30-line tail held 25 lines of GET /health and none of
// the dispatch output we were looking for.
app.use(morgan("dev", { skip: (req) => req.path === "/health" }));
// No CORS: the browser only ever talks to Nginx on the same origin.

app.get("/health", healthRoute(SERVICE));

await connectDB(SERVICE);
await getRedis();
// One hop: Nginx. Without this, req.ip is the gateway container for every
// caller, so the per-address limiter keys the entire internet to one bucket.
app.set("trust proxy", 1);
app.use("/api", await userRateLimiter());

app.use("/public", express.static("public"));
app.use("/api/shop", shopRouter);
app.use("/api/item", itemRouter);
// Service-to-service only. Never routed by Nginx; guarded by x-internal-key.
app.use("/internal", internalRouter);

app.listen(PORT, () => logger.info(`${SERVICE} listening on ${PORT}`));
