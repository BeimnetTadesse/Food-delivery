// Exercises the Redis-backed pieces against a real Redis: cache-aside and its
// invalidation, the geospatial rider index, the checkpoint throttle, the
// dispatch ranking formula, and the OSRM fallback.
//
//   redis-server --daemonize yes && node tests/unit/redis-layer.test.js
process.env.REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";
process.env.OSRM_URL = "http://127.0.0.1:1";        // unreachable, on purpose

const { getRedis, cacheAside, invalidate } = await import("../../shared/redis.js");
const { upsertRiderPosition, ridersWithin, getRiderPosition,
        shouldCheckpoint, haversineMeters } = await import("../../shared/geo.js");
const { routeBetween } = await import("../../services/tracking-dispatch/osrm.js");
const { rankCandidates, LOAD_PENALTY_SECONDS } =
  await import("../../services/tracking-dispatch/dispatch.js");

let pass = 0, total = 0;
const check = (label, cond, extra = "") => {
  total++; if (cond) pass++;
  console.log(`${cond ? "PASS " : "FAIL "} ${label}${extra ? " — " + extra : ""}`);
};

const redis = await getRedis();
await redis.flushDb();

// ---- cache-aside -------------------------------------------------------
let loads = 0;
const load = async () => { loads++; return { items: ["pizza", "burger"] }; };

const first = await cacheAside("menu:shop:test", 60, load);
const second = await cacheAside("menu:shop:test", 60, load);
check("cache-aside loads once and serves the second read from Redis",
  loads === 1 && second.items.length === 2, `loader ran ${loads}x`);

await invalidate("menu:shop:test");
await cacheAside("menu:shop:test", 60, load);
check("invalidation forces the next read back to the database", loads === 2);

const ttl = await redis.ttl("menu:shop:test");
check("the cached entry carries a TTL", ttl > 0 && ttl <= 60, `ttl=${ttl}s`);

// ---- geospatial index --------------------------------------------------
// Three riders around Addis Ababa, one of them far away.
await upsertRiderPosition("rider-near",  38.7613, 9.0108);
await upsertRiderPosition("rider-mid",   38.7700, 9.0150);
await upsertRiderPosition("rider-far",   38.9000, 9.2000);   // ~25 km out

const within = await ridersWithin(38.7613, 9.0108, 5);
const ids = within.map((r) => r.member);
check("GEOSEARCH finds riders inside the 5 km radius",
  ids.includes("rider-near") && ids.includes("rider-mid"));
check("GEOSEARCH excludes riders outside it", !ids.includes("rider-far"));
check("results come back nearest first", ids[0] === "rider-near", ids.join(" < "));

const pos = await getRiderPosition("rider-mid");
check("a rider's position reads back correctly",
  Math.abs(pos.lat - 9.0150) < 0.001 && Math.abs(pos.lon - 38.7700) < 0.001);

// ---- checkpoint throttle ------------------------------------------------
const c1 = await shouldCheckpoint("rider-near", 15);
const c2 = await shouldCheckpoint("rider-near", 15);
const c3 = await shouldCheckpoint("rider-near", 15);
check("the Mongo checkpoint fires once and is then suppressed",
  c1 === true && c2 === false && c3 === false);

// ---- haversine ----------------------------------------------------------
const m = haversineMeters({ lat: 9.0108, lon: 38.7613 }, { lat: 9.0150, lon: 38.7700 });
check("haversine distance is plausible", m > 900 && m < 1300, `${Math.round(m)} m`);

// ---- OSRM fallback (OSRM is deliberately unreachable) -------------------
const route = await routeBetween({ lat: 9.0108, lon: 38.7613 }, { lat: 9.0150, lon: 38.7700 });
check("routing falls back to a straight line when OSRM is down",
  route.source === "haversine" && route.geometry.length === 2 && route.etaSeconds > 0,
  `eta ${route.etaSeconds}s`);

const cachedRoute = await routeBetween({ lat: 9.0108, lon: 38.7613 }, { lat: 9.0150, lon: 38.7700 });
check("the route is cached in Redis", cachedRoute.etaSeconds === route.etaSeconds);

// ---- dispatch ranking ---------------------------------------------------
// rider-near is closest but already has one delivery; rider-mid is free.
// The load penalty should put rider-mid first.
const fakeTimes = async (riders) => riders.map((r) =>
  r.riderId === "rider-near" ? 120 : 300);

const ranked = await rankCandidates({ lat: 9.0108, lon: 38.7613 }, {
  loadFor: async () => new Map([["rider-near", 1]]),
  travelTimes: fakeTimes,
});
check("a busy nearby rider is outranked by a free one further away",
  ranked[0].riderId === "rider-mid",
  ranked.map((r) => `${r.riderId}:${r.score}`).join(" "));
check("the score is travel time plus the load penalty",
  ranked.find((r) => r.riderId === "rider-near").score === 120 + LOAD_PENALTY_SECONDS);

const saturated = await rankCandidates({ lat: 9.0108, lon: 38.7613 }, {
  loadFor: async () => new Map([["rider-near", 2], ["rider-mid", 2]]),
  travelTimes: fakeTimes,
});
check("riders at the two-delivery cap are not offered more work", saturated.length === 0);

await redis.flushDb();
await redis.quit();
console.log(`\n${pass}/${total} checks passed`);
process.exit(pass === total ? 0 : 1);
