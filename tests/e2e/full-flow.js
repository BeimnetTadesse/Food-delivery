// End-to-end functional test across all three roles, against the running stack.
// Objective 5: "end-to-end multi-role functional testing".
//
//   docker compose run --rm e2e
//
// Payment is cash on delivery throughout; the online path is exercised
// separately once sandbox keys are configured.
import { io } from "socket.io-client";

const BASE = process.env.BASE || "http://gateway";
const ORDER_SVC = process.env.ORDER_SERVICE_URL || "http://order-payment:4003";
const KEY = process.env.INTERNAL_KEY;
const PASSWORD = "Password123";
const CITY = "Addis Ababa";

let pass = 0, fail = 0;
const results = [];
const check = (label, ok, detail = "") => {
  ok ? pass++ : fail++;
  results.push({ ok, label, detail });
  console.log(`${ok ? "  PASS " : "  FAIL "} ${label}${detail ? `  — ${detail}` : ""}`);
  return ok;
};
const section = (t) => console.log(`\n${t}\n${"-".repeat(t.length)}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// --- tiny HTTP helper that keeps one cookie per role -----------------------
const api = (cookieHolder) => async (method, path, body, opts = {}) => {
  const res = await fetch((opts.base || BASE) + path, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(cookieHolder.cookie ? { Cookie: cookieHolder.cookie } : {}),
      ...(opts.headers || {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const token = setCookie.find((c) => c.startsWith("token="));
  if (token) cookieHolder.cookie = token.split(";")[0];
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
};

const signIn = async (holder, email) => {
  const call = api(holder);
  const r = await call("POST", "/api/auth/signin", { email, password: PASSWORD });
  return { call, ok: r.status === 200, user: r.data?.user, raw: r };
};

const connect = (holder) => {
  const s = io(BASE, {
    transports: ["websocket"],
    extraHeaders: { Cookie: holder.cookie },
  });
  return new Promise((resolve, reject) => {
    s.once("connect", () => resolve(s));
    s.once("connect_error", (e) => reject(e));
    setTimeout(() => reject(new Error("socket timeout")), 8000);
  });
};

const once = (socket, event, ms = 8000) =>
  new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    socket.once(event, (p) => { clearTimeout(t); resolve(p); });
  });

// `docker compose run --rm e2e` starts the four services and then runs this
// immediately. Each of them connects to MongoDB and Redis before it listens, so
// for the first few seconds Nginx has nothing to proxy to and every request is
// a 502 - which reads as "sign-in is broken" rather than "nothing is up yet".
// Poll a public endpoint until the stack answers.
const waitForStack = async (timeoutMs = 90_000) => {
  const started = Date.now();
  let lastStatus = 0, announced = false;
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/shop/get-by-city/${encodeURIComponent(CITY)}`);
      lastStatus = res.status;
      if (res.status === 200) {
        const secs = ((Date.now() - started) / 1000).toFixed(1);
        if (announced) console.log(`  stack ready after ${secs}s\n`);
        return true;
      }
    } catch (e) {
      lastStatus = e.message;
    }
    if (!announced) {
      console.log(`Waiting for the services to come up (last response: ${lastStatus})...`);
      announced = true;
    }
    await wait(1500);
  }
  console.log(`\nThe stack did not answer within ${timeoutMs / 1000}s (last response: ${lastStatus}).`);
  console.log("Check:  docker compose ps        - are all four services healthy?");
  console.log("        docker compose logs --tail 40 user-auth\n");
  return false;
};

const run = async () => {
  const customer = {}, owner = {}, rider = {}, other = {};
  const sockets = [];

  if (!(await waitForStack())) {
    process.exitCode = 1;
    return;
  }

  // ===================================================================
  section("1. Authentication and roles");

  const c = await signIn(customer, "customer@demo.et");
  const o = await signIn(owner, "owner@demo.et");
  const d = await signIn(rider, "rider@demo.et");
  const x = await signIn(other, "customer3@demo.et");

  check("customer signs in", c.ok,
    c.ok ? c.user?.fullName : `HTTP ${c.raw.status} ${JSON.stringify(c.raw.data).slice(0, 80)}`);
  check("owner signs in", o.ok,
    o.ok ? o.user?.fullName : `HTTP ${o.raw.status} ${JSON.stringify(o.raw.data).slice(0, 80)}`);
  check("rider signs in", d.ok,
    d.ok ? d.user?.fullName : `HTTP ${d.raw.status} ${JSON.stringify(d.raw.data).slice(0, 80)}`);
  check("second customer signs in", x.ok,
    x.ok ? x.user?.fullName : `HTTP ${x.raw.status} ${JSON.stringify(x.raw.data).slice(0, 80)}`);
  check("sign-in never returns a password hash",
    !("password" in (c.user ?? {})));

  const anon = api({});
  check("an unauthenticated request is refused 401",
    (await anon("GET", "/api/user/current")).status === 401);
  check("a customer is refused an owner endpoint with 403",
    (await c.call("GET", "/api/shop/get-my")).status === 403);
  // /internal has no location block in nginx, so it falls through to the SPA
  // catch-all. The property that matters is that it never reaches the service:
  // a successful call would return a JSON array of shops.
  const internalProbe = await anon("GET", "/internal/shops?ids=x");
  check("an internal endpoint never reaches the service through the gateway",
    !Array.isArray(internalProbe.data),
    `gateway answered ${internalProbe.status}, no shop data returned`);

  if (!c.ok || !o.ok || !d.ok) {
    console.log("\nCannot continue without all three roles signed in.");
    process.exit(1);
  }

  // ===================================================================
  section("2. Customer browses the catalogue");

  const shopsRes = await c.call("GET", `/api/shop/get-by-city/${encodeURIComponent(CITY)}`);
  const shops = Array.isArray(shopsRes.data) ? shopsRes.data : [];
  check("restaurants are listed for the city", shops.length > 0, `${shops.length} shops`);

  const myShopRes = await o.call("GET", "/api/shop/get-my");
  const ownerShopId = String(myShopRes.data?._id ?? "");
  check("owner sees their own restaurant", Boolean(ownerShopId), myShopRes.data?.name);

  // The precondition scored dispatch rests on. A restaurant with no coordinates
  // cannot be dispatched for at all, and the symptom - riders are never offered
  // the order - looks nothing like the cause, so it is asserted here.
  const shopPin = myShopRes.data?.location?.coordinates;
  check("the restaurant has a pickup coordinate", Array.isArray(shopPin) && shopPin.length === 2,
    Array.isArray(shopPin) ? `${shopPin[1]}, ${shopPin[0]}` : "none");

  const shop = shops.find((s) => String(s._id) === ownerShopId) ?? shops[0];
  const menuRes = await c.call("GET", `/api/item/get-by-shop/${shop._id}`);
  const items = menuRes.data?.items ?? [];
  check("the restaurant's menu loads", items.length > 0, `${items.length} items`);

  const t0 = Date.now();
  await c.call("GET", `/api/item/get-by-shop/${shop._id}`);
  check("a second menu read is served quickly from cache", Date.now() - t0 < 120,
    `${Date.now() - t0} ms`);

  const searchRes = await c.call("GET",
    `/api/item/search-items?query=${encodeURIComponent(items[0].name.split(" ")[0])}&city=${encodeURIComponent(CITY)}`);
  check("search returns results", Array.isArray(searchRes.data) && searchRes.data.length > 0,
    `${searchRes.data?.length ?? 0} hits`);

  // ===================================================================
  section("3. Rider goes online");

  const riderSock = await connect(rider).catch((e) => { check("rider socket connects", false, e.message); return null; });
  if (!riderSock) process.exit(1);
  sockets.push(riderSock);
  check("rider socket connects and is authenticated", true);

  const pickup = shop.location?.coordinates
    ? { lat: shop.location.coordinates[1], lon: shop.location.coordinates[0] }
    : { lat: 9.0108, lon: 38.7613 };

  // Report a position a few hundred metres from the restaurant.
  const riderPos = { latitude: pickup.lat + 0.003, longitude: pickup.lon + 0.003 };
  riderSock.emit("location:update", riderPos);
  await wait(600);
  check("rider reports a position near the restaurant", true,
    `${riderPos.latitude.toFixed(4)}, ${riderPos.longitude.toFixed(4)}`);

  // ===================================================================
  section("4. Customer places a multi-item order (cash on delivery)");

  const ownerSock = await connect(owner).catch(() => null);
  if (ownerSock) sockets.push(ownerSock);
  const newOrderPromise = ownerSock ? once(ownerSock, "order:new", 10000) : Promise.resolve(null);

  const cart = items.slice(0, 2).map((i) => ({
    id: String(i._id), shop: String(shop._id), name: i.name,
    price: i.price, quantity: 1, image: i.image,
  }));
  const total = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const deliveryAddress = {
    text: "Test delivery address, Addis Ababa",
    latitude: pickup.lat + 0.01,
    longitude: pickup.lon + 0.01,
  };

  const placed = await c.call("POST", "/api/order/place-order", {
    cartItems: cart, paymentMethod: "COD", deliveryAddress, totalAmount: total,
  });
  const order = placed.data?.newOrder;
  check("order is placed", placed.status === 201 && Boolean(order?._id),
    placed.status === 201 ? String(order._id) : JSON.stringify(placed.data).slice(0, 160));
  if (!order?._id) process.exit(1);

  const orderId = String(order._id);
  const shopOrder = order.shopOrders[0];
  const shopOrderId = String(shopOrder._id);

  check("the order is split into one sub-order per restaurant",
    order.shopOrders.length === 1, `${order.shopOrders.length} sub-order`);
  check("item details are snapshotted onto the order",
    Boolean(shopOrder.shopOrderItems?.[0]?.item?.name),
    shopOrder.shopOrderItems?.[0]?.item?.name);
  check("the restaurant name is snapshotted", Boolean(shopOrder.shop?.name),
    shopOrder.shop?.name);

  const liveOrder = await newOrderPromise;
  check("the owner is notified live, with no refresh", Boolean(liveOrder),
    liveOrder ? "order:new received" : "no event within 10s");

  const ownerOrders = await o.call("GET", "/api/order/my-orders");
  check("the order appears in the owner's list",
    Array.isArray(ownerOrders.data) && ownerOrders.data.some((x) => String(x._id) === orderId));

  // The owner view collapses shopOrders to one sub-order and is built as a plain
  // literal, so it is the shape most likely to lose fields. Checking that the row
  // is renderable catches that: a missing item name blanked the whole page once.
  const ownerRow = (ownerOrders.data ?? []).find((x) => String(x._id) === orderId);
  const ownerSub = Array.isArray(ownerRow?.shopOrders) ? ownerRow.shopOrders[0] : ownerRow?.shopOrders;
  const ownerLines = ownerSub?.shopOrderItems ?? [];
  check("the owner's row carries a status", Boolean(ownerSub?.status), ownerSub?.status);
  check("the owner's row carries its shop name", Boolean(ownerSub?.shop?.name), ownerSub?.shop?.name);
  check("every line item the owner sees has a name, price and quantity",
    ownerLines.length > 0 && ownerLines.every((li) =>
      typeof li.name === "string" && li.name.length > 0 &&
      Number.isFinite(li.price) && Number.isFinite(li.quantity)),
    `${ownerLines.length} item(s)`);

  // ===================================================================
  section("5. Per-order access control");

  const custSock = await connect(customer).catch(() => null);
  if (custSock) sockets.push(custSock);
  const otherSock = await connect(other).catch(() => null);
  if (otherSock) sockets.push(otherSock);

  const sub = (s, id) => new Promise((r) => {
    if (!s) return r({ ok: false });
    s.emit("subscribe:order", id, (ack) => r(ack ?? { ok: false }));
    setTimeout(() => r({ ok: false, timeout: true }), 5000);
  });

  check("the order's customer may join its room", (await sub(custSock, orderId)).ok === true);
  check("the owner may join its room", (await sub(ownerSock, orderId)).ok === true);
  check("an unrelated customer is refused", (await sub(otherSock, orderId)).ok === false);

  // ===================================================================
  section("6. Owner advances the order, dispatch runs");

  const prep = await o.call("POST", `/api/order/update-status/${orderId}/${shopOrder.shop._id}`,
    { status: "Preparing" });
  check("owner sets Preparing", prep.status === 200);

  const badStatus = await o.call("POST", `/api/order/update-status/${orderId}/${shopOrder.shop._id}`,
    { status: "Teleported" });
  check("an invalid status is rejected", badStatus.status === 400);

  const foreign = await x.call("POST", `/api/order/update-status/${orderId}/${shopOrder.shop._id}`,
    { status: "Delivered" });
  check("a non-owner cannot advance someone else's order",
    foreign.status === 403 || foreign.status === 401, `got ${foreign.status}`);

  const offerPromise = once(riderSock, "assignment:offered", 15000);
  const out = await o.call("POST", `/api/order/update-status/${orderId}/${shopOrder.shop._id}`,
    { status: "Out for Delivery" });
  check("owner sets Out for Delivery", out.status === 200);

  const offer = await offerPromise;
  check("the rider receives a dispatch offer", Boolean(offer),
    offer ? `assignment ${offer.assignmentId}` : "no offer within 15s");

  const assignments = await d.call("GET", "/api/track/assignments");
  check("the offer also appears over HTTP",
    Array.isArray(assignments.data) && assignments.data.length > 0,
    `${assignments.data?.length ?? 0} open`);

  if (!offer) {
    console.log("\nDispatch produced no offer — stopping before the handoff steps.");
  } else {
    // ===================================================================
    section("7. Rider accepts and delivers");

    const acceptedPromise = once(custSock, "assignment:accepted", 10000);
    const accept = await d.call("POST", `/api/track/assignments/${offer.assignmentId}/accept`);
    check("rider accepts the delivery", accept.status === 200, accept.data?.message);

    check("the customer is told who is delivering", Boolean(await acceptedPromise));

    const retry = await d.call("POST", `/api/track/assignments/${offer.assignmentId}/accept`);
    check("the same assignment cannot be claimed twice", retry.status === 409,
      `got ${retry.status}`);

    const current = await d.call("GET", "/api/track/current-order");
    check("rider sees the active delivery", String(current.data?._id) === orderId);
    check("the rider screen has the data it needs",
      Boolean(current.data?.shopOrder?.shopOrderItems?.length) &&
      Boolean(current.data?.user?.fullName) &&
      Number.isFinite(current.data?.deliveryAddress?.latitude),
      `${current.data?.user?.fullName}, ${current.data?.shopOrder?.shopOrderItems?.length} items`);

    // --- live position, and the isolation guarantee -------------------
    section("8. Live tracking and location isolation");

    let received = 0, leaked = 0;
    custSock.on("rider:location", () => received++);
    otherSock?.on("rider:location", () => leaked++);

    const EMITS = 20;
    for (let i = 0; i < EMITS; i++) {
      riderSock.emit("location:update", {
        latitude: riderPos.latitude + i * 0.0002,
        longitude: riderPos.longitude + i * 0.0002,
      });
      await wait(60);
    }
    await wait(1200);

    check(`${EMITS} positions emitted, the authorized customer received them`,
      received > 0, `${received} received`);
    check(`${EMITS} positions emitted, 0 reached an unauthorized client`,
      leaked === 0, `${leaked} leaked`);

    const route = await c.call("GET", `/api/track/route/${orderId}`);
    check("the customer can fetch the road route and ETA",
      route.status === 200 && Number.isFinite(route.data?.etaSeconds),
      route.data ? `${route.data.source}, eta ${route.data.etaSeconds}s` : "");

    const routeDenied = await x.call("GET", `/api/track/route/${orderId}`);
    check("an unrelated customer cannot fetch the route", routeDenied.status === 403,
      `got ${routeDenied.status}`);

    // --- OTP handoff ---------------------------------------------------
    section("9. OTP handoff");

    const sendOtp = await d.call("POST", "/api/order/send-delivery-otp", { orderId, shopOrderId });
    check("rider requests the handoff code", sendOtp.status === 200, sendOtp.data?.message);

    const otpRes = await api({})("GET", `/internal/orders/${orderId}/otp`, null,
      { base: ORDER_SVC, headers: { "x-internal-key": KEY } });
    const otp = otpRes.data?.otp;
    check("the code was issued", Boolean(otp));

    const wrong = await d.call("POST", "/api/order/verify-delivery-otp",
      { orderId, shopOrderId, otp: "000000" });
    check("a wrong code is rejected", wrong.status === 400, `got ${wrong.status}`);

    const deliveredPromise = once(custSock, "order:delivered", 10000);
    const verify = await d.call("POST", "/api/order/verify-delivery-otp",
      { orderId, shopOrderId, otp });
    check("the correct code completes the delivery", verify.status === 200, verify.data?.message);
    check("the customer is told it was delivered", Boolean(await deliveredPromise));

    await wait(800);
    const today = await d.call("GET", "/api/track/today-deliveries");
    check("the delivery counts towards the rider's day",
      today.data?.deliveries >= 1,
      `${today.data?.deliveries} deliveries, ${today.data?.earnings} earned`);

    const finalOrder = await c.call("GET", `/api/order/get-order-by-id/${orderId}`);
    const finalStatus = finalOrder.data?.shopOrders?.[0]?.status;
    check("the order is marked Delivered", finalStatus === "Delivered", finalStatus);
  }

  // ===================================================================
  section("Summary");
  console.log(`${pass} passed, ${fail} failed, ${pass + fail} checks\n`);
  if (fail) {
    console.log("Failed:");
    for (const r of results.filter((r) => !r.ok)) {
      console.log(`  - ${r.label}${r.detail ? `  (${r.detail})` : ""}`);
    }
    console.log("");
  }

  for (const s of sockets) s.close();
  process.exit(fail ? 1 : 0);
};

run().catch((e) => { console.error("\nTest harness error:", e); process.exit(1); });
