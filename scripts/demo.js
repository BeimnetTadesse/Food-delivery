// Sets up one clean delivery scenario you can drive by hand, with the
// restaurant, the rider and the customer all at the same coordinate.
//
//   docker compose run --rm demo
//
// This is not the seeder. It adds three accounts and one restaurant on top of
// whatever is already there, and it is safe to run again: everything is keyed
// by email or shop name, so a second run updates rather than duplicates.
//
// Why a separate script: dispatch only considers riders within 5 km of the
// restaurant, so a hand-driven test needs the two to be deliberately close.
// The browser reports its real location, which on a laptop is wherever the
// wifi says you are - often tens of kilometres from the seeded restaurants.
// This places everything at one known point you then fake in DevTools.
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { createClient } from "redis";

const HOST = process.env.MONGO_HOST || "mongo";
const uri = (db) => `mongodb://${HOST}:27017/${db}`;

const CITY = process.env.SEED_CITY || "Addis Ababa";
const STATE = process.env.SEED_STATE || "Addis Ababa";
const PASSWORD = "Password123";

// Meskel Square unless told otherwise. Override to run the demo somewhere else:
//   docker compose run --rm -e DEMO_LAT=8.98 -e DEMO_LON=38.79 demo
const LAT = Number(process.env.DEMO_LAT ?? 9.0108);
const LON = Number(process.env.DEMO_LON ?? 38.7613);

// Roughly 400 m north-east of the restaurant: close enough to be inside the
// 5 km dispatch radius, far enough apart that the map has two distinct pins
// and the route line is visible.
const CUSTOMER_LAT = LAT + 0.0036;
const CUSTOMER_LON = LON + 0.0036;

const MENU = [
  { name: "Doro Wat", cat: "Injera & Wot", price: 480, desc: "Slow-cooked chicken in berbere sauce with a boiled egg." },
  { name: "Beyaynetu", cat: "Shiro & Fasting", price: 420, desc: "A platter of fasting stews and greens on injera." },
  { name: "Shekla Tibs", cat: "Tibs", price: 620, desc: "Sizzling beef cubes with rosemary, onion and jalapeno." },
  { name: "Kitfo Special", cat: "Kitfo", price: 650, desc: "Minced beef with mitmita and spiced butter, with ayib." },
  { name: "Shiro Firfir", cat: "Shiro & Fasting", price: 400, desc: "Chickpea stew folded through torn injera." },
  { name: "Buna", cat: "Tea & Coffee", price: 400, desc: "Ethiopian coffee, brewed to order." },
];

const slug = (c) => c.toLowerCase().replace(/ & /g, "-and-").replace(/\s+/g, "-");
const imageFor = (category) => `/public/uploads/food/${slug(category)}.jpg`;

const run = async () => {
  const users = await mongoose.createConnection(uri("users_db")).asPromise();
  const menu = await mongoose.createConnection(uri("menu_db")).asPromise();
  const orders = await mongoose.createConnection(uri("orders_db")).asPromise();
  const tracking = await mongoose.createConnection(uri("tracking_db")).asPromise();

  const U = users.collection("users");
  const S = menu.collection("shops");
  const I = menu.collection("items");

  const hash = await bcrypt.hash(PASSWORD, 10);
  const now = new Date();

  // Upsert by email so running this twice updates the same three accounts
  // instead of creating a second set with the same names.
  const upsertUser = async (fullName, email, role, lat, lon, mobile) => {
    await U.updateOne(
      { email },
      {
        $set: {
          fullName, role, mobile, password: hash,
          isOtpVerified: false, isOnline: false,
          location: { type: "Point", coordinates: [lon, lat] },
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true }
    );
    return U.findOne({ email });
  };

  const owner = await upsertUser("Owner Test", "demo.owner@forkly.et", "owner", LAT, LON, "0911000001");
  const rider = await upsertUser("Rider Test", "demo.rider@forkly.et", "deliveryBoy", LAT, LON, "0911000002");
  const customer = await upsertUser("Customer Test", "demo.customer@forkly.et", "user", CUSTOMER_LAT, CUSTOMER_LON, "0911000003");

  // ---- the restaurant, at exactly the demo coordinate ----
  const SHOP_NAME = "Forkly Test Kitchen";
  await S.updateOne(
    { name: SHOP_NAME },
    {
      $set: {
        name: SHOP_NAME, city: CITY, state: STATE,
        address: "Meskel Square area, Addis Ababa",
        image: "/public/uploads/food/injera-and-wot.jpg",
        owner: owner._id,
        // The pickup point dispatch measures rider travel time from. Without
        // it this restaurant could never be dispatched for.
        location: { type: "Point", coordinates: [LON, LAT] },
        opensAt: "00:00", closesAt: "23:59",
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );
  const shop = await S.findOne({ name: SHOP_NAME });

  // ---- menu ----
  await I.deleteMany({ shop: shop._id });
  const items = MENU.map((d) => ({
    name: d.name, category: d.cat, foodType: "non-veg",
    price: d.price, description: d.desc,
    image: imageFor(d.cat), shop: shop._id,
    isAvailable: true,
    rating: { average: 4.6, userCount: 120 },
    createdAt: now, updatedAt: now,
  }));
  const ins = await I.insertMany(items);
  await S.updateOne({ _id: shop._id }, { $set: { items: Object.values(ins.insertedIds) } });

  // ---- clear this scenario's past runs so each test starts clean ----
  const oldOrders = await orders.collection("orders")
    .find({ user: customer._id }).project({ _id: 1 }).toArray();
  const oldIds = oldOrders.map((o) => o._id);
  await orders.collection("orders").deleteMany({ user: customer._id });
  if (oldIds.length) {
    await tracking.collection("deliveryassignments").deleteMany({ order: { $in: oldIds } });
  }
  await tracking.collection("deliveryassignments").deleteMany({ assignedTo: rider._id });

  // The rider's live position is keyed by user id in Redis. A stale entry from
  // a previous run would leave a ghost rider in the dispatch radius.
  try {
    const redis = createClient({ url: process.env.REDIS_URL || "redis://redis:6379" });
    await redis.connect();
    await redis.zRem("riders:live", String(rider._id));
    await redis.del(`ckpt:${rider._id}`);
    await redis.quit();
  } catch (e) {
    console.warn(`Could not clean Redis: ${e.message}`);
  }

  console.log(`
Demo scenario ready
===================

  Restaurant   ${SHOP_NAME}
  Location     ${LAT}, ${LON}
  Menu         ${ins.insertedCount} dishes, all available
  Cleared      ${oldIds.length} previous order(s) from this scenario

Logins (password: ${PASSWORD})

  Owner      demo.owner@forkly.et       avatar shows O
  Rider      demo.rider@forkly.et       avatar shows R
  Customer   demo.customer@forkly.et    avatar shows C

Each needs its OWN browser profile. Tabs in one profile share one cookie jar,
so signing in as a second role silently replaces the first one's session.

Set this location in Chrome DevTools for BOTH the rider and customer windows
  DevTools -> three dots -> More tools -> Sensors -> Location -> Other

  Latitude    ${LAT}
  Longitude   ${LON}

The rider must sit inside 5 km of the restaurant or dispatch will never offer
them the delivery. At the coordinate above they are standing on its doorstep.
`);

  await Promise.all([users.close(), menu.close(), orders.close(), tracking.close()]);
};

run().catch((e) => { console.error(e); process.exit(1); });
