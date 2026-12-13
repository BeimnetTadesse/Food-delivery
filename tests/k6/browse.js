// Browse scenario — the cached read path.
//
// Exercises restaurant-menu and the Redis cache-aside layer: the city shop
// list, one restaurant's menu, and search. This is the scenario that shows what
// the cache is worth; run it once with Redis caching and once without to get
// that number.
//
// NFR-01/02/03: >= 200 VUs, p95 < 300 ms, < 1% failures.
//
//   k6 run -e BASE=http://localhost tests/k6/browse.js
//
// It signs in as the seeded load-test account so the rate limiter's
// LOADTEST_USER_ID skip applies; 200 VUs from one machine would otherwise share
// a single per-address bucket and the failures would be 429s, not real ones.
import http from "k6/http";
import { check, sleep, fail } from "k6";

export const options = {
  stages: [
    { duration: "1m", target: 50 },
    { duration: "2m", target: 200 },
    { duration: "3m", target: 200 },
    { duration: "1m", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<300"],
    http_req_failed: ["rate<0.01"],
    "http_req_duration{name:items_by_shop}": ["p(95)<150"],
  },
};

const BASE = __ENV.BASE || "http://localhost";
const CITY = __ENV.CITY || "Addis Ababa";

// Runs once, before the virtual users start. Discovering the shop here means
// nobody has to paste an id off the seeder's output.
export function setup() {
  const auth = http.post(
    `${BASE}/api/auth/signin`,
    JSON.stringify({ email: "loadtest@demo.et", password: "Password123" }),
    { headers: { "Content-Type": "application/json" } }
  );
  if (auth.status !== 200) fail(`cannot sign in the load-test account: ${auth.status}`);
  const token = auth.cookies?.token?.[0]?.value;

  const shops = http.get(`${BASE}/api/shop/get-by-city/${encodeURIComponent(CITY)}`);
  if (shops.status !== 200) fail(`no shops in ${CITY}: ${shops.status} - seed the database first`);
  const list = shops.json();
  if (!list?.length) fail(`no shops in ${CITY} - run: docker compose run --rm seed`);

  return { token, shopId: list[0]._id, shopCount: list.length };
}

export default function (data) {
  const headers = data.token ? { Authorization: `Bearer ${data.token}` } : {};

  const shops = http.get(`${BASE}/api/shop/get-by-city/${encodeURIComponent(CITY)}`,
    { headers, tags: { name: "shops_by_city" } });
  check(shops, { "shops 200": (r) => r.status === 200 });

  // The hot path: served from Redis on all but the first request of each TTL.
  const items = http.get(`${BASE}/api/item/get-by-shop/${data.shopId}`,
    { headers, tags: { name: "items_by_shop" } });
  check(items, { "items 200": (r) => r.status === 200 });

  const search = http.get(
    `${BASE}/api/item/search-items?query=tibs&city=${encodeURIComponent(CITY)}`,
    { headers, tags: { name: "search" } });
  check(search, { "search 200": (r) => r.status === 200 });

  sleep(1);
}
