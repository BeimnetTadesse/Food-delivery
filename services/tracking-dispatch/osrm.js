// services/tracking-dispatch/osrm.js — road routing + ETA, with cache and fallback.
import { getRedis } from "../../shared/redis.js";
import { haversineMeters } from "../../shared/geo.js";
import logger from "../../shared/logger.js";

const BASE = process.env.OSRM_URL || "http://osrm:5000";
const r4 = (n) => Number(n).toFixed(4);

// A hanging routing call must not hang the request that triggered it. The whole
// value of the Haversine fallback is that it arrives quickly, so the call is
// abandoned after four seconds and the fallback takes over.
const TIMEOUT_MS = Number(process.env.OSRM_TIMEOUT_MS || 4000);

// The public demo server (proposal 7.1: "public OSRM API fallback") asks callers
// to identify themselves. Harmless against our own container, required manners
// against theirs.
const fetchOsrm = (url) => fetch(url, {
  signal: AbortSignal.timeout(TIMEOUT_MS),
  headers: { "User-Agent": "forkly-capstone/1.0 (SWEG5021 student project)" },
});

// One /table call ranks every candidate rider at once — far cheaper than one
// /route per rider, which matters under k6 load.
export const travelTimesToPickup = async (riders, pickup) => {
  const coords = [[pickup.lon, pickup.lat], ...riders.map((x) => [x.lon, x.lat])]
    .map(([lon, lat]) => `${lon},${lat}`).join(";");
  try {
    const res = await fetchOsrm(`${BASE}/table/v1/driving/${coords}?sources=0`);
    const data = await res.json();
    return data.durations[0].slice(1);        // seconds, rider order preserved
  } catch (e) {
    logger.warn(`OSRM table failed, using haversine: ${e.message}`);
    return riders.map((x) =>
      haversineMeters({ lat: pickup.lat, lon: pickup.lon }, x) / (20_000 / 3600));
  }
};

export const routeBetween = async (from, to) => {
  const key = `route:${r4(from.lat)},${r4(from.lon)}:${r4(to.lat)},${r4(to.lon)}`;
  const redis = await getRedis();
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit);

  let out;
  try {
    const url = `${BASE}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}` +
                `?overview=full&geometries=geojson`;
    const data = await (await fetchOsrm(url)).json();
    const leg = data.routes[0];
    out = {
      geometry: leg.geometry.coordinates.map(([lon, lat]) => [lat, lon]), // Leaflet order
      etaSeconds: Math.round(leg.duration),
      distanceMeters: Math.round(leg.distance),
      source: "osrm",
    };
  } catch (e) {
    // Documented fallback, risk R5. Say so in the report; do not hide it.
    logger.warn(`OSRM route failed, straight line: ${e.message}`);
    const m = haversineMeters(from, to);
    out = {
      geometry: [[from.lat, from.lon], [to.lat, to.lon]],
      etaSeconds: Math.round(m / (20_000 / 3600)),
      distanceMeters: Math.round(m),
      source: "haversine",
    };
  }
  // A real route is stable, so cache it for five minutes. A fallback is cached
  // for thirty seconds only: otherwise, the moment OSRM comes up, the same
  // coordinates would keep returning straight lines until the entry expired.
  await redis.set(key, JSON.stringify(out), { EX: out.source === "osrm" ? 300 : 30 });
  return out;
};
