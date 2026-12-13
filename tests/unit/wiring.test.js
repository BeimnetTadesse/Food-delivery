// Imports every module in every service and checks the HTTP guards.
// Catches the mistakes that only show up at container start: a default import
// where the module exports a name, a moved file, a typo in a route import.
//
//   node tests/unit/wiring.test.js
process.env.JWT_SECRET = "test-secret";
process.env.INTERNAL_KEY = "test-internal";
process.env.REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";
process.env.MENU_SERVICE_URL = "http://127.0.0.1:1";
process.env.USER_SERVICE_URL = "http://127.0.0.1:1";
process.env.ORDER_SERVICE_URL = "http://127.0.0.1:1";

import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import assert from "node:assert/strict";

let pass = 0, total = 0;
const check = (label, cond, extra = "") => {
  total++; if (cond) pass++;
  console.log(`${cond ? "PASS " : "FAIL "} ${label}${extra ? " — " + extra : ""}`);
};

// ---- every module loads -------------------------------------------------
const MODULES = [
  "../../shared/auth.js", "../../shared/redis.js", "../../shared/events.js",
  "../../shared/geo.js", "../../shared/health.js", "../../shared/db.js",
  "../../shared/logger.js", "../../shared/notify.js", "../../shared/payment.js",
  "../../shared/storage.js", "../../shared/rateLimit.js",

  "../../services/user-auth/controllers/auth.controllers.js",
  "../../services/user-auth/controllers/user.controllers.js",
  "../../services/user-auth/routes/auth.routes.js",
  "../../services/user-auth/routes/user.routes.js",
  "../../services/user-auth/routes/internal.routes.js",
  "../../services/user-auth/helpers.js",

  "../../services/restaurant-menu/controllers/shop.controllers.js",
  "../../services/restaurant-menu/controllers/item.controllers.js",
  "../../services/restaurant-menu/routes/shop.routes.js",
  "../../services/restaurant-menu/routes/item.routes.js",
  "../../services/restaurant-menu/routes/internal.routes.js",
  "../../services/restaurant-menu/cache.js",

  "../../services/order-payment/controllers/order.controllers.js",
  "../../services/order-payment/routes/order.routes.js",
  "../../services/order-payment/routes/internal.routes.js",
  "../../services/order-payment/clients/menuClient.js",
  "../../services/order-payment/clients/userClient.js",
  "../../services/order-payment/events.js",

  "../../services/tracking-dispatch/socket.js",
  "../../services/tracking-dispatch/acl.js",
  "../../services/tracking-dispatch/dispatch.js",
  "../../services/tracking-dispatch/osrm.js",
  "../../services/tracking-dispatch/events.js",
  "../../services/tracking-dispatch/controllers/track.controllers.js",
  "../../services/tracking-dispatch/routes/track.routes.js",
  "../../services/tracking-dispatch/clients/orderClient.js",
  "../../services/tracking-dispatch/clients/userClient.js",
];

let bad = [];
for (const m of MODULES) {
  try { await import(m); } catch (e) { bad.push(`${m}: ${e.message}`); }
}
check(`all ${MODULES.length} modules import cleanly`, bad.length === 0, bad.join(" | "));

// ---- the auth middleware ------------------------------------------------
const { verifyJwt, requireRole, internalOnly, signToken } = await import("../../shared/auth.js");

const app = express();
app.use(cookieParser());   // every service mounts this before verifyJwt
app.get("/open", (_q, s) => s.json({ ok: true }));
app.get("/any", verifyJwt, (q, s) => s.json({ userId: q.userId, role: q.role }));
app.get("/owner", verifyJwt, requireRole("owner"), (_q, s) => s.json({ ok: true }));
app.get("/internal", internalOnly, (_q, s) => s.json({ ok: true }));

const server = app.listen(0);
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;
const get = (path, headers = {}) => fetch(base + path, { headers });

check("an unauthenticated call to a public route succeeds",
  (await get("/open")).status === 200);
check("an unauthenticated call to a guarded route is 401",
  (await get("/any")).status === 401);
check("a tampered token is 401",
  (await get("/any", { Cookie: "token=abc.def.ghi" })).status === 401);

const ownerToken = signToken("owner-1", "owner");
const userToken = signToken("user-1", "user");

const me = await (await get("/any", { Cookie: `token=${userToken}` })).json();
check("the role claim travels in the JWT and reaches the handler",
  me.userId === "user-1" && me.role === "user", JSON.stringify(me));

check("an owner route accepts an owner",
  (await get("/owner", { Cookie: `token=${ownerToken}` })).status === 200);
check("an owner route rejects a customer with 403",
  (await get("/owner", { Cookie: `token=${userToken}` })).status === 403);
check("a Bearer token is accepted as well as a cookie",
  (await get("/any", { Authorization: `Bearer ${userToken}` })).status === 200);

// ---- internal endpoints -------------------------------------------------
check("an internal endpoint rejects a caller with no key",
  (await get("/internal")).status === 403);
check("an internal endpoint rejects a wrong key",
  (await get("/internal", { "x-internal-key": "nope" })).status === 403);
check("an internal endpoint accepts the right key",
  (await get("/internal", { "x-internal-key": "test-internal" })).status === 200);
check("a valid user JWT does NOT open an internal endpoint",
  (await get("/internal", { Cookie: `token=${ownerToken}` })).status === 403);

// ---- adapters default to offline-safe modes ----------------------------
const { createPaymentOrder } = await import("../../shared/payment.js");
const order = await createPaymentOrder({ amount: 250 });
check("the payment adapter works with no keys configured",
  order.status === "created" && order.amount === 25000, order.id);

const { sendOtp } = await import("../../shared/notify.js");
const sent = await sendOtp({ to: "0911000000", otp: "123456" });
check("the notify adapter delivers to the console with no SMTP configured",
  sent.via === "console");

server.close();
console.log(`\n${pass}/${total} checks passed`);
process.exit(pass === total ? 0 : 1);
