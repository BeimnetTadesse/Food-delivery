// Rebuilds the nested shapes the web client expects, from this service's own
// snapshots plus at most one call to user-auth for names and phone numbers.
//
// The upstream monolith used Mongoose populate() across Shop, Item and User.
// Those documents live in other services' databases now, so populate throws
// ("Schema hasn't been registered for model ..."). Composing the response here
// keeps the client unchanged and the services uncoupled.
import { getUsers } from "./clients/userClient.js";
import logger from "../../shared/logger.js";

// A Mongoose document's own enumerable keys are internals ($__, _doc, $isNew),
// so spreading one yields none of its fields. Convert before spreading, always.
const toPlain = (d) => (d?.toObject ? d.toObject() : d);

const asItem = (raw) => {
  const li = toPlain(raw);
  return {
    ...li,
    item: { _id: li.item, name: li.name, image: li.image ?? null, price: li.price },
  };
};

export const hydrateOrders = async (orders) => {
  const list = Array.isArray(orders) ? orders : [orders];
  const plain = list.map((o) => (o?.toObject ? o.toObject() : o)).filter(Boolean);

  // Every person referenced anywhere in these orders, in one request.
  const ids = new Set();
  for (const o of plain) {
    if (o.user) ids.add(String(o.user));
    const subs = Array.isArray(o.shopOrders) ? o.shopOrders
      : o.shopOrders ? [o.shopOrders] : [];
    for (const so of subs) {
      if (so.assignedDeliveryBoy) ids.add(String(so.assignedDeliveryBoy));
    }
  }

  let people = new Map();
  if (ids.size) {
    try {
      const rows = await getUsers([...ids]);
      people = new Map(rows.map((u) => [String(u._id), u]));
    } catch (e) {
      logger.warn(`hydrate: user service unavailable (${e.message})`);
    }
  }

  const person = (id) =>
    id ? people.get(String(id)) ?? { _id: id, fullName: "Unknown", mobile: "" } : null;

  const hydrateShopOrder = (raw) => {
    const so = toPlain(raw);
    return {
    ...so,
    shop: { _id: so.shop, name: so.shopName ?? "Restaurant" },
    assignedDeliveryBoy: person(so.assignedDeliveryBoy),
    shopOrderItems: (so.shopOrderItems ?? []).map(asItem),
    };
  };

  const out = plain.map((o) => ({
    ...o,
    user: person(o.user),
    // The owner view collapses shopOrders to the single sub-order that belongs
    // to that owner, so this has to handle both shapes.
    shopOrders: Array.isArray(o.shopOrders)
      ? o.shopOrders.map(hydrateShopOrder)
      : o.shopOrders
        ? hydrateShopOrder(o.shopOrders)
        : o.shopOrders,
  }));

  return Array.isArray(orders) ? out : out[0];
};
