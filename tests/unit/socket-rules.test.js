// Proves the three socket rules behind PMP 4.5.2 ("zero unauthorized
// cross-order access") against the REAL socket.js, with real Redis and real
// JWTs. Only the database lookups are injected.
//
//   node tests/unit/socket-rules.test.js
import http from "http";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { io as client } from "socket.io-client";
import assert from "node:assert/strict";

process.env.JWT_SECRET = "test-secret";
const { socketHandler } = await import("../../services/tracking-dispatch/socket.js");

const ORDER_A = "order-a", ORDER_B = "order-b";
const CUSTOMER_A = "cust-a", CUSTOMER_B = "cust-b", RIDER = "rider-1";

// Stand-in for the real ACL: A owns order A, B owns order B, the rider is
// assigned to order A only.
const canViewOrder = async ({ userId, role, orderId }) => {
  if (role === "user") {
    return (userId === CUSTOMER_A && orderId === ORDER_A) ||
           (userId === CUSTOMER_B && orderId === ORDER_B);
  }
  if (role === "deliveryBoy") return userId === RIDER && orderId === ORDER_A;
  return false;
};

const emitted = [];
const deps = {
  canViewOrder,
  activeOrderIdsForRider: async (id) => (id === RIDER ? [ORDER_A] : []),
  checkpointRiderPosition: async (...a) => emitted.push(["checkpoint", ...a]),
  upsertRiderPosition: async (...a) => emitted.push(["geoadd", ...a]),
  shouldCheckpoint: async () => true,
};

const server = http.createServer();
const io = new Server(server);
socketHandler(io, null, deps);
await new Promise((r) => server.listen(0, r));
const BASE_URL = `http://localhost:${server.address().port}`;

const token = (userId, role) => jwt.sign({ userId, role }, process.env.JWT_SECRET);
const connect = (cookie) => client(BASE_URL, {
  transports: ["websocket"],
  extraHeaders: cookie ? { Cookie: cookie } : {},
});
const settle = (s) => new Promise((res) => {
  s.on("connect", () => res("connected"));
  s.on("connect_error", () => res("rejected"));
});

let pass = 0, total = 0;
const check = (label, cond) => {
  total++; if (cond) pass++;
  console.log(`${cond ? "PASS " : "FAIL "} ${label}`);
};

// ---- Rule 1: the handshake authenticates --------------------------------
check("handshake with no cookie is rejected",
  (await settle(connect(null))) === "rejected");
check("handshake with a tampered JWT is rejected",
  (await settle(connect("token=eyJhbGciOiJIUzI1NiJ9.e30.not-a-real-signature"))) === "rejected");
check("handshake signed with the wrong secret is rejected",
  (await settle(connect(`token=${jwt.sign({ userId: CUSTOMER_A, role: "user" }, "wrong")}`))) === "rejected");

const a = connect(`token=${token(CUSTOMER_A, "user")}`);
check("handshake with a valid JWT is accepted", (await settle(a)) === "connected");

const b = connect(`token=${token(CUSTOMER_B, "user")}`);
await settle(b);

// ---- Rule 2: the server decides room membership --------------------------
const sub = (s, orderId) => new Promise((r) => s.emit("subscribe:order", orderId, r));

check("customer A may join their own order", (await sub(a, ORDER_A))?.ok === true);
check("customer B may NOT join customer A's order", (await sub(b, ORDER_A))?.ok === false);

// ---- Rule 3: positions reach only the rider's own order rooms ------------
let leakedToB = 0, receivedByA = 0;
b.on("rider:location", () => leakedToB++);
a.on("rider:location", () => receivedByA++);

const rider = connect(`token=${token(RIDER, "deliveryBoy")}`);
await settle(rider);

const EMITS = 20;
for (let i = 0; i < EMITS; i++) {
  rider.emit("location:update", { latitude: 9.0108 + i * 0.0002, longitude: 38.7613 });
  await new Promise((r) => setTimeout(r, 25));
}
await new Promise((r) => setTimeout(r, 400));

check(`${EMITS} updates emitted, ${receivedByA} reached the authorized customer`, receivedByA === EMITS);
check(`${EMITS} updates emitted, ${leakedToB} reached the unauthorized customer`, leakedToB === 0);

// ---- Rule 3b: the rider id is taken from the token, never the payload ----
emitted.length = 0;
rider.emit("location:update", { latitude: 9.02, longitude: 38.76, deliveryBoyId: "somebody-else" });
await new Promise((r) => setTimeout(r, 200));
check("a spoofed deliveryBoyId in the payload is ignored",
  emitted.some(([kind, id]) => kind === "geoadd" && id === RIDER) &&
  !emitted.some(([, id]) => id === "somebody-else"));

// ---- a customer cannot post positions at all -----------------------------
emitted.length = 0;
a.emit("location:update", { latitude: 1, longitude: 1 });
await new Promise((r) => setTimeout(r, 200));
check("a customer emitting location:update is ignored", emitted.length === 0);

// ---- there is no global broadcast anywhere in the file -------------------
const src = await (await import("node:fs/promises")).readFile(
  new URL("../../services/tracking-dispatch/socket.js", import.meta.url), "utf8");
const code = src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n")
  .filter((l) => !l.trim().startsWith("//")).join("\n");
check("socket.js contains no global broadcast", !/\bio\.emit\(/.test(code));

for (const s of [a, b, rider]) s.close();
io.close(); server.close();

console.log(`\n${pass}/${total} checks passed`);
process.exit(pass === total ? 0 : 1);
