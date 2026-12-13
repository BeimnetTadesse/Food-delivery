// services/order-payment/clients/menuClient.js
// Coupling cut #1: order-payment must never import Shop or open menu_db.
const BASE = process.env.MENU_SERVICE_URL;

export const getShops = async (shopIds) => {
  const res = await fetch(`${BASE}/internal/shops?ids=${shopIds.join(",")}`, {
    headers: { "x-internal-key": process.env.INTERNAL_KEY },
  });
  if (!res.ok) throw new Error(`Menu service unavailable (${res.status})`);
  return res.json();                       // [{ _id, name, owner, city, address }]
};
