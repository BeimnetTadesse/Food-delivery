// restaurant-menu cache keys and invalidation.
//
// Cache-aside, as required by PMP Objective 5. Menu browsing is the hottest
// read path in the system and the reason p95 stays under 300 ms at 200 VUs;
// measure it with the cache on and off and put both numbers in the report.
import { cacheAside, invalidate } from "../../shared/redis.js";

const slug = (s) => String(s).trim().toLowerCase();

export const KEYS = {
  menuByShop: (shopId) => `menu:shop:${shopId}`,
  shopsByCity: (city) => `shops:city:${slug(city)}`,
  itemsByCity: (city) => `items:city:${slug(city)}`,
  search: (city, q) => `search:${slug(city)}:${slug(q)}`,
};

export const TTL = {
  menu: 60,
  city: 60,
  search: 30,     // short, so search results self-heal without explicit purge
};

export const cached = cacheAside;

// Called after every write that could change what a reader sees.
export const invalidateShop = async (shopId, city) => {
  const keys = [KEYS.menuByShop(shopId)];
  if (city) keys.push(KEYS.shopsByCity(city), KEYS.itemsByCity(city));
  await invalidate(...keys);
};
