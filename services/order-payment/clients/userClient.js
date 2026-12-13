// services/order-payment/clients/userClient.js
// Minimal profile lookup. Returns name, mobile and role only — this service
// never sees an email, a password hash or an OTP field.
const BASE = process.env.USER_SERVICE_URL;

export const getUsers = async (userIds) => {
  if (!userIds?.length) return [];
  const res = await fetch(`${BASE}/internal/users?ids=${userIds.join(",")}`, {
    headers: { "x-internal-key": process.env.INTERNAL_KEY },
  });
  if (!res.ok) throw new Error(`User service unavailable (${res.status})`);
  return res.json();
};
