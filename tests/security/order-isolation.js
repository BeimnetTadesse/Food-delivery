// Acceptance criterion (PMP 4.5.2): zero unauthorized cross-order access.
// Produces the number that goes in the report:
//   "20 position updates emitted, 0 received by an unauthorized client".
//
// Usage: node tests/security/order-isolation.js
// Needs three seeded accounts and one order belonging to customer A.
import { io } from "socket.io-client";

const BASE = process.env.BASE || "http://localhost";
const { COOKIE_A, COOKIE_B, COOKIE_RIDER, ORDER_A } = process.env;

const connect = (cookie) =>
  io(BASE, { extraHeaders: cookie ? { Cookie: cookie } : {}, transports: ["websocket"] });

const expectFail = (label, cookie) => new Promise((resolve) => {
  const s = connect(cookie);
  s.on("connect", () => { console.log(`FAIL  ${label}: handshake accepted`); s.close(); resolve(false); });
  s.on("connect_error", () => { console.log(`PASS  ${label}: handshake rejected`); resolve(true); });
});

const run = async () => {
  let pass = 0, total = 0;
  const tally = (ok) => { total++; if (ok) pass++; };

  // 1 + 2 — unauthenticated and tampered handshakes
  tally(await expectFail("no cookie", null));
  tally(await expectFail("tampered JWT", "token=eyJhbGciOiJIUzI1NiJ9.e30.bad"));

  // 3 — customer B subscribes to customer A's order
  const b = connect(COOKIE_B);
  await new Promise((r) => b.on("connect", r));
  const ack = await new Promise((r) => b.emit("subscribe:order", ORDER_A, r));
  console.log(ack?.ok === false ? "PASS  cross-order subscribe denied"
                                : "FAIL  cross-order subscribe ALLOWED");
  tally(ack?.ok === false);

  // 4 — B listens while the rider moves. This is the headline number.
  let leaked = 0;
  b.on("rider:location", () => leaked++);

  const rider = connect(COOKIE_RIDER);
  await new Promise((r) => rider.on("connect", r));
  const EMITS = 20;
  for (let i = 0; i < EMITS; i++) {
    rider.emit("location:update", { latitude: 9.0108 + i * 0.0002, longitude: 38.7613 });
    await new Promise((r) => setTimeout(r, 100));
  }
  await new Promise((r) => setTimeout(r, 1000));
  console.log(`${leaked === 0 ? "PASS" : "FAIL"}  ${EMITS} updates emitted, ${leaked} received by an unauthorized client`);
  tally(leaked === 0);

  b.close(); rider.close();
  console.log(`\n${pass}/${total} checks passed`);
  process.exit(pass === total ? 0 : 1);
};
run();
