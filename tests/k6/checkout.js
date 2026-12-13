// Checkout scenario — the authenticated write path.
//
// This is the scenario that matters for acceptance criterion 3. The browse
// scenario never touches order-payment, so scaling order-payment cannot change
// its numbers; this one places orders and reads them back, so it does.
//
// Mix per iteration: 1 order placed, 2 reads of the customer's own orders.
// Writes are the expensive side, reads are what a customer actually does more
// of while waiting, and the ratio keeps the database from being the only thing
// under test.
//
//   k6 run -e BASE=http://localhost tests/k6/checkout.js
//
// Expect the order collection to grow by tens of thousands of documents. Re-seed
// afterwards:  docker compose run --rm seed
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
    "http_req_duration{name:place_order}": ["p(95)<500"],
  },
};

const BASE = __ENV.BASE || "http://localhost";
const CITY = __ENV.CITY || "Addis Ababa";

export function setup() {
  const auth = http.post(
    `${BASE}/api/auth/signin`,
    JSON.stringify({ email: "loadtest@demo.et", password: "Password123" }),
    { headers: { "Content-Type": "application/json" } }
  );
  if (auth.status !== 200) fail(`cannot sign in the load-test account: ${auth.status}`);
  const token = auth.cookies?.token?.[0]?.value;
  if (!token) fail("sign-in returned no token cookie");

  const shops = http.get(`${BASE}/api/shop/get-by-city/${encodeURIComponent(CITY)}`);
  const list = shops.json();
  if (!list?.length) fail("no shops - run: docker compose run --rm seed");

  const shop = list[0];
  const itemsRes = http.get(`${BASE}/api/item/get-by-shop/${shop._id}`);
  const items = itemsRes.json();
  if (!items?.length) fail(`restaurant ${shop.name} has no menu items`);

  // Two dishes, so each order carries more than one line.
  const picked = items.slice(0, 2).map((i) => ({
    id: i._id, name: i.name, price: i.price, image: i.image,
    shop: shop._id, shopName: shop.name, quantity: 1, foodType: i.foodType,
  }));

  return { token, cartItems: picked,
           totalAmount: picked.reduce((s, i) => s + i.price * i.quantity, 0) };
}

export default function (data) {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${data.token}`,
  };

  const placed = http.post(
    `${BASE}/api/order/place-order`,
    JSON.stringify({
      cartItems: data.cartItems,
      paymentMethod: "COD",
      totalAmount: data.totalAmount,
      deliveryAddress: {
        text: "Bole Road, Addis Ababa",
        latitude: 9.0108 + (Math.random() - 0.5) * 0.02,
        longitude: 38.7613 + (Math.random() - 0.5) * 0.02,
      },
    }),
    { headers, tags: { name: "place_order" } }
  );
  check(placed, { "order placed": (r) => r.status === 201 || r.status === 200 });

  // What a waiting customer does: look at the order, twice.
  for (let i = 0; i < 2; i++) {
    const mine = http.get(`${BASE}/api/order/my-orders`,
      { headers, tags: { name: "my_orders" } });
    check(mine, { "my-orders 200": (r) => r.status === 200 });
    sleep(0.5);
  }

  sleep(1);
}
