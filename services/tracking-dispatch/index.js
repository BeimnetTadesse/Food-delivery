import express from "express";
import dotenv from "dotenv";
dotenv.config();
import http from "http";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import morgan from "morgan";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";

import connectDB from "../../shared/db.js";
import logger from "../../shared/logger.js";
import { healthRoute } from "../../shared/health.js";
import { userRateLimiter } from "../../shared/rateLimit.js";
import { getRedis, getPubSubPair } from "../../shared/redis.js";
import trackRouter from "./routes/track.routes.js";
import { socketHandler } from "./socket.js";
import { registerEventHandlers } from "./events.js";

const SERVICE = "tracking-dispatch";
const PORT = process.env.PORT || 4004;

const app = express();
const server = http.createServer(app);

app.use(express.json());
app.use(cookieParser());
app.use(helmet());
// Health checks run every few seconds in six containers and drowned the
// application log: a 30-line tail held 25 lines of GET /health and none of
// the dispatch output we were looking for.
app.use(morgan("dev", { skip: (req) => req.path === "/health" }));

app.get("/health", healthRoute(SERVICE));

await connectDB(SERVICE);
const redis = await getRedis();
// One hop: Nginx. Without this, req.ip is the gateway container for every
// caller, so the per-address limiter keys the entire internet to one bucket.
app.set("trust proxy", 1);
app.use("/api", await userRateLimiter());


const io = new Server(server, { path: "/socket.io" });
app.set("io", io);   // controllers emit into rooms through req.app.get("io")

// Redis adapter: without it, a broadcast from replica A never reaches a client
// connected to replica B. This is risk R3 in the register, closed in one line.
const { pub, sub } = await getPubSubPair();
io.adapter(createAdapter(pub, sub));

app.use("/api/track", trackRouter);

socketHandler(io, redis);
await registerEventHandlers(io);

server.listen(PORT, () => logger.info(`${SERVICE} listening on ${PORT}`));
