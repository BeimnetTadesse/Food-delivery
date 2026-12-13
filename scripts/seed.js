// Seeds all four databases with enough data to make a load test mean something:
// 20 restaurants, 200 menu items, 100 customers, 8 riders.
//
//   docker compose run --rm seed
//
// Prints the SHOP_ID and the load-test user id that k6 needs, and the demo
// logins. Idempotent: it wipes the seeded collections first.
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { createClient } from "redis";

const HOST = process.env.MONGO_HOST || "mongo";
const uri = (db) => `mongodb://${HOST}:27017/${db}`;

const CITY = process.env.SEED_CITY || "Addis Ababa";
const STATE = process.env.SEED_STATE || "Addis Ababa";
const PASSWORD = "Password123";

// Where the seeded restaurants and riders are placed. Defaults to central
// Addis Ababa; override with SEED_LAT / SEED_LON to put the demo data around
// wherever the machine running the demo actually is, so the 5 km dispatch
// radius behaves as designed instead of excluding everyone.
const CENTER = {
  lat: Number(process.env.SEED_LAT ?? 9.0108),
  lon: Number(process.env.SEED_LON ?? 38.7613),
};
const jitter = (d = 0.03) => (Math.random() - 0.5) * 2 * d;

// Each dish is tied to the category whose photograph it actually matches, so
// the picture on a card always agrees with its name. Prices are in Birr and
// nothing is listed below 400.
//
// To use your own photography: drop a JPEG named <category-slug>.jpg into
// services/restaurant-menu/public/uploads/food/ and re-seed. The slug is the
// category lowercased with " & " as "-and-" and spaces as "-".
const MENU = [
  // --- Ethiopian ---
  { name: "Beyaynetu", cat: "Injera & Wot", price: 560, desc: "A platter of vegetable and lentil stews served on injera. Fully fasting." },
  { name: "Doro Wat", cat: "Injera & Wot", price: 720, desc: "Chicken slow-simmered in berbere sauce with a boiled egg." },
  { name: "Key Wat", cat: "Injera & Wot", price: 780, desc: "Tender beef stewed down in spiced berbere butter." },
  { name: "Shiro", cat: "Shiro & Fasting", price: 480, desc: "Ground chickpea stew simmered with garlic and berbere." },
  { name: "Misir Wat", cat: "Shiro & Fasting", price: 470, desc: "Red lentils cooked with onion, garlic and berbere." },
  { name: "Atkilt Wat", cat: "Shiro & Fasting", price: 450, desc: "Cabbage, carrot and potato gently spiced with turmeric." },
  { name: "Doro Tibs", cat: "Tibs", price: 760, desc: "Chicken sautéed with rosemary, onion and green chilli." },
  { name: "Shekla Tibs", cat: "Tibs", price: 880, desc: "Brought to the table still sizzling on a clay plate." },
  { name: "Awaze Tibs", cat: "Kitfo", price: 840, desc: "Cubed beef tossed through awaze and clarified butter." },
  { name: "Kitfo", cat: "Kitfo", price: 880, desc: "Minced beef with mitmita and spiced butter, served leb leb." },
  { name: "Firfir", cat: "Breakfast", price: 430, desc: "Shredded injera tossed in berbere sauce. A morning staple." },
  { name: "Chechebsa", cat: "Breakfast", price: 410, desc: "Torn flatbread fried in spiced butter, honey on the side." },
  { name: "Ful", cat: "Breakfast", price: 420, desc: "Stewed fava beans with onion, tomato and a swirl of yoghurt." },

  // --- international, matched to their photographs ---
  { name: "Margherita Pizza", cat: "Pizza", price: 640, desc: "San Marzano tomato, mozzarella and basil on a thin base." },
  { name: "Pepperoni Pizza", cat: "Pizza", price: 720, desc: "Double pepperoni, mozzarella and oregano." },
  { name: "Cheeseburger", cat: "Burgers", price: 580, desc: "Beef patty, aged cheddar, pickles and house sauce." },
  { name: "Bacon Burger", cat: "Burgers", price: 620, desc: "Smoked bacon, melted cheese and crisp lettuce." },
  { name: "Club Sandwich", cat: "Sandwiches", price: 520, desc: "Triple-decker with chicken, egg, tomato and lettuce." },
  { name: "Chicken Wrap", cat: "Rolls", price: 490, desc: "Grilled chicken, garlic sauce and salad in a warm wrap." },
  { name: "Penne Arrabbiata", cat: "Pasta", price: 610, desc: "Penne in garlic, tomato and chilli, with garlic bread." },
  { name: "Creamy Alfredo", cat: "Pasta", price: 680, desc: "Fresh pasta in parmesan cream with garlic bread." },
  { name: "Greek Salad", cat: "Salads", price: 450, desc: "Cucumber, olives, feta and tomato in olive oil." },
  { name: "Chicken Quinoa Bowl", cat: "Healthy Food", price: 640, desc: "Grilled chicken, avocado, roast vegetables and quinoa." },
  { name: "Vegan Harvest Bowl", cat: "Vegan", price: 520, desc: "Seasonal vegetables, grains and berries with tahini." },
  { name: "Roast Chicken", cat: "Chicken", price: 820, desc: "Half a chicken roasted with rosemary and lemon." },
  { name: "Chicken Chow Mein", cat: "Chinese", price: 560, desc: "Wok-fried noodles with chicken and spring onion." },
  { name: "Egg Fried Rice", cat: "Chinese", price: 500, desc: "Wok-fried rice with egg, spring onion and soy." },
  { name: "Sambusa", cat: "Snacks", price: 400, desc: "Crisp pastry parcels filled with spiced lentils." },
  { name: "Loaded Fries", cat: "Street Food", price: 420, desc: "Fries with awaze mayo and crisp onion." },
  { name: "Tiramisu", cat: "Desserts", price: 470, desc: "Espresso-soaked sponge with mascarpone and cocoa." },
  { name: "Chocolate Cake", cat: "Cakes", price: 450, desc: "Dark chocolate sponge with a glossy ganache." },
  { name: "Ice Cream Sundae", cat: "Ice Cream", price: 400, desc: "Three scoops with berries and a wafer." },
  { name: "Macchiato", cat: "Tea & Coffee", price: 400, desc: "Ethiopian arabica with a touch of steamed milk." },
  { name: "Mango Juice", cat: "Juices", price: 410, desc: "Fresh mango, pressed to order." },
  { name: "Avocado Juice", cat: "Beverages", price: 420, desc: "Thick layered avocado juice, the Addis way." },
  { name: "Milkshake", cat: "Shakes", price: 430, desc: "Chocolate, strawberry or vanilla, blended thick." },
  { name: "Family Combo", cat: "Combo Meals", price: 1180, desc: "Two mains, two sides and four drinks." },
];

const CATEGORIES = [...new Set(MENU.map((m) => m.cat))];

// Restaurant names, one per shop.
const SHOP_WORDS = ["Addis", "Entoto", "Sheger", "Habesha", "Bole", "Lucy", "Kaffa",
  "Rift Valley", "Blue Nile", "Sabean", "Tomoca", "Yod", "Enat", "Gursha", "Meskel",
  "Arada", "Piassa", "Kazanchis", "Zoma", "Awash"];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
// Real photographs, served by restaurant-menu and proxied by the gateway.
const slug = (c) => c.toLowerCase().replace(/ & /g, "-and-").replace(/\s+/g, "-");
const imageFor = (category) => `/public/uploads/food/${slug(category)}.jpg`;
const SHOP_BANNERS = ["burgers", "pizza", "tibs", "injera-and-wot", "breakfast", "combo-meals"]
  .map((n) => `/public/uploads/food/${n}.jpg`);

const run = async () => {
  const users = await mongoose.createConnection(uri("users_db")).asPromise();
  const menu = await mongoose.createConnection(uri("menu_db")).asPromise();
  const orders = await mongoose.createConnection(uri("orders_db")).asPromise();
  const tracking = await mongoose.createConnection(uri("tracking_db")).asPromise();

  const U = users.collection("users");
  const S = menu.collection("shops");
  const I = menu.collection("items");

  await Promise.all([
    U.deleteMany({}), S.deleteMany({}), I.deleteMany({}),
    orders.collection("orders").deleteMany({}),
    tracking.collection("deliveryassignments").deleteMany({}),
  ]);

  const hash = await bcrypt.hash(PASSWORD, 10);
  const now = new Date();
  const base = (fullName, email, role, extra = {}) => ({
    fullName, email, password: hash, role, mobile: "0911000000",
    isOtpVerified: false, isOnline: false,
    location: { type: "Point", coordinates: [CENTER.lon + jitter(), CENTER.lat + jitter()] },
    createdAt: now, updatedAt: now, ...extra,
  });

  // ---- customers ----
  const customers = Array.from({ length: 100 }, (_, i) =>
    base(`Customer ${i + 1}`, `customer${i + 1}@demo.et`, "user"));
  customers[0] = base("Demo Customer", "customer@demo.et", "user");
  // k6 runs as this account, which the user-scoped rate limiter skips.
  customers[1] = base("Load Test", "loadtest@demo.et", "user");

  // ---- riders ----
  const riders = Array.from({ length: 8 }, (_, i) =>
    base(`Rider ${i + 1}`, `rider${i + 1}@demo.et`, "deliveryBoy"));
  riders[0] = base("Demo Rider", "rider@demo.et", "deliveryBoy");

  // ---- owners, one per shop ----
  const owners = SHOP_WORDS.map((w, i) =>
    base(`${w} Owner`, `owner${i + 1}@demo.et`, "owner"));
  owners[0] = base("Demo Owner", "owner@demo.et", "owner");

  await U.insertMany([...customers, ...riders, ...owners]);

  // ---- shops ----
  const shops = SHOP_WORDS.map((w, i) => ({
    _id: new mongoose.Types.ObjectId(),
    name: `${w} Kitchen`,
    image: SHOP_BANNERS[i % SHOP_BANNERS.length],
    owner: owners[i]._id,
    city: CITY, state: STATE,
    address: `${w} Street, ${CITY}`,
    // Restaurants carry their own coordinates, so dispatch can rank riders by
    // travel time to the PICKUP point rather than to the customer.
    location: { type: "Point", coordinates: [CENTER.lon + jitter(0.02), CENTER.lat + jitter(0.02)] },
    opensAt: "08:00",
    closesAt: "22:00",
    items: [],
    createdAt: now, updatedAt: now,
  }));

  // ---- 10 items per shop ----
  const items = [];
  for (const shop of shops) {
    // Ten distinct dishes per restaurant, drawn without replacement so no
    // menu repeats itself and no name needs a number after it.
    const menu = [...MENU].sort(() => Math.random() - 0.5).slice(0, 10);
    for (const dish of menu) {
      const item = {
        _id: new mongoose.Types.ObjectId(),
        name: dish.name,
        description: dish.desc,
        image: imageFor(dish.cat),
        shop: shop._id,
        category: dish.cat,
        // the listed price, give or take 12%, never below 400
        price: Math.max(400, Math.round((dish.price * (0.88 + Math.random() * 0.24)) / 5) * 5),
        foodType: ["Shiro & Fasting", "Salads", "Vegan", "Juices", "Beverages",
                   "Shakes", "Ice Cream", "Cakes", "Desserts", "Tea & Coffee"]
                   .includes(dish.cat) ? "veg" : "non-veg",
        rating: { average: Number((3.8 + Math.random() * 1.2).toFixed(1)),
                  userCount: Math.floor(40 + Math.random() * 400) },
        // One dish in twelve starts sold out, so the owner's stock switch and
        // the customer's "Sold out" overlay have something to show on a fresh
        // database without anyone having to toggle one first.
        isAvailable: Math.random() > 0.08,
        createdAt: now, updatedAt: now,
      };
      items.push(item);
      shop.items.push(item._id);
    }
  }

  await S.insertMany(shops);
  await I.insertMany(items);

  console.log(`
Seeded
  ${customers.length} customers, ${riders.length} riders, ${owners.length} owners
  ${shops.length} shops, ${items.length} items, all in ${CITY}
  centred on ${CENTER.lat.toFixed(4)}, ${CENTER.lon.toFixed(4)} (within ~2 km)

Demo logins (password: ${PASSWORD})
  customer@demo.et   owner@demo.et   rider@demo.et

For the k6 run:
  SHOP_ID=${shops[0]._id}
  LOADTEST_USER_ID=${customers[1]._id}   <- put this in .env so the limiter skips it
`);

  // Seeding replaces every document, so every cached read, every rider
  // position and every cached authorization now refers to records that no
  // longer exist. Clearing Redis here keeps the two stores consistent.
  try {
    const redis = createClient({ url: process.env.REDIS_URL || "redis://redis:6379" });
    await redis.connect();
    await redis.flushAll();
    await redis.quit();
    console.log("Redis cleared (cache, rider positions, authorization cache)\n");
  } catch (e) {
    console.warn(`Could not clear Redis: ${e.message}`);
    console.warn("Run: docker compose exec redis redis-cli FLUSHALL\n");
  }

  await Promise.all([users.close(), menu.close(), orders.close(), tracking.close()]);
};

run().catch((e) => { console.error(e); process.exit(1); });
