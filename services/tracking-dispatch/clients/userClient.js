const BASE = process.env.USER_SERVICE_URL;
const headers = () => ({ "x-internal-key": process.env.INTERNAL_KEY });

export const getUsers = async (ids) => {
  if (!ids?.length) return [];
  const res = await fetch(`${BASE}/internal/users?ids=${ids.join(",")}`, { headers: headers() });
  if (!res.ok) return [];
  return res.json();
};

// Throttled durable checkpoint of a rider's position (every 15 s, not every
// ping). Best-effort: Redis holds the truth, this is only the cold-start copy.
export const checkpointRiderPosition = async (riderId, lon, lat) => {
  await fetch(`${BASE}/internal/riders/${riderId}/position`, {
    method: "POST",
    headers: { ...headers(), "content-type": "application/json" },
    body: JSON.stringify({ lon, lat }),
  }).catch(() => {});
};
