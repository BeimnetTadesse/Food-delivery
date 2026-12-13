// tracking-dispatch -> order-payment. Used only by the room ACL and by the
// rider's current-order screen. Never a direct read of orders_db.
const BASE = process.env.ORDER_SERVICE_URL;
const headers = () => ({ "x-internal-key": process.env.INTERNAL_KEY });

export const getOrderParties = async (orderId) => {
  const res = await fetch(`${BASE}/internal/orders/${orderId}/parties`, { headers: headers() });
  if (!res.ok) throw new Error(`order service ${res.status}`);
  return res.json();                       // { customerId, ownerIds: [...] }
};

export const getOrderSummary = async (orderId) => {
  const res = await fetch(`${BASE}/internal/orders/${orderId}/summary`, { headers: headers() });
  if (!res.ok) throw new Error(`order service ${res.status}`);
  return res.json();
};
