# ADR-005: Self-hosted OSRM on a regional extract, called server-side, with a Haversine fallback

- **Status:** accepted
- **Date:** 2026-12-13
- **Deciders:** Bezawit Taye, Abraham Shimels
- **Standard:** ISO/IEC/IEEE 42010:2022 · format MADR
- **Relates to:** FR-17, FR-18, FR-19, NFR-16; risk R5

## Context and problem statement

Two features need road distances rather than straight lines. The customer's map
should show the route the rider will actually take and when they will arrive,
and dispatch should rank riders by how long they will really take to reach the
restaurant — a rider 800 m away across a river is further than one 1.5 km away
on the same road.

A straight line is wrong in both places, and visibly so on a map.

## Decision drivers

- Road geometry and arrival estimate on the map (FR-18)
- Travel times for ranking, for up to ten candidates at once (FR-17)
- No paid service and no API key (NFR-15)
- Must fit in the memory of a student laptop alongside everything else (NFR-16)
- Must not fail the demonstration if routing is unavailable (risk R5)

## Considered options

1. **A commercial routing API** — Google Directions, Mapbox.
2. **The public OSRM demo server** at `router.project-osrm.org`.
3. **Self-hosted OSRM** in a container on a regional `.osm.pbf` extract.
4. **Haversine distance only**, no routing engine.

## Decision outcome

Chosen: **option 3**, self-hosted OSRM on `ethiopia-latest.osm.pbf` prepared
with the MLD pipeline, with **option 4 retained as an automatic fallback**.

Three details matter.

**The extract is regional, not planetary.** Ethiopia is roughly 50 MB and
prepares in about 45 minutes with a working-set near 2 GB. A continental or
planetary extract would not fit. This is risk R5's mitigation made concrete.

**The service is called from the backend, never the browser.** Tracking and
Dispatch owns the OSRM client. The frontend asks for a route by order id and
receives geometry and an ETA; it does not know OSRM exists. This keeps the
routing engine off the public network, lets us cache, and means swapping the
engine later touches one file.

**Dispatch uses `/table`, not repeated `/route`.** One matrix call returns the
travel time from every candidate rider to the pickup point. Ten `/route` calls
per dispatch would be ten round trips on a path that runs under load.

Routes are cached in Redis under coordinates rounded to four decimal places
(about 11 m) with a 300-second TTL. A rider moving down a street re-requests
almost the same route every few seconds; rounding collapses those into one
entry.

When OSRM is unreachable the client returns a two-point straight line, an ETA
from Haversine distance at an assumed 20 km/h, and `source: "haversine"`. The
map draws the fallback as a **dashed** line with the ETA marked *estimated*,
so a viewer can tell the difference. Dispatch degrades the same way, ranking by
straight-line time instead.

## Consequences

**Good**

- The map shows a real road route and a real arrival estimate, which is the
  most visible piece of innovation in the project (rubric §4.3, 15%).
- Dispatch ranks by travel time rather than by crow-flight distance, which is
  what Objective 4 asks for.
- Nothing depends on a key, a quota or an internet connection at demo time.
- The fallback is tested: `redis-layer.test.js` runs with OSRM pointed at a
  dead port and asserts the straight-line answer and its caching.

**Accepted costs**

- A 45-minute, 2 GB preparation step that must be done before the demo and
  cannot be rushed on the day. It is the longest-running task in the project
  and therefore starts first.
- The prepared graph is hundreds of megabytes and is git-ignored; each machine
  that runs the demo prepares its own or copies the folder.
- ETAs use OSRM's default car profile, which ignores traffic. Stated as a
  limitation in the report rather than papered over.
- The 20 km/h fallback speed is a flat assumption, not a measurement.

**Follow-up**

- If the graph is not ready in time, the system still runs. The report must
  then say plainly that routing ran in fallback mode and why, rather than
  leaving FR-18 looking unimplemented.

## Pros and cons of the other options

### Commercial routing API
- Good: best quality, traffic-aware, no preparation step.
- Bad: needs a key and a billing account, fails NFR-15, and puts the
  demonstration at the mercy of a quota and the venue's internet.

### Public OSRM demo server
- Good: zero setup, real road routing.
- Bad: rate-limited and explicitly not for production use. A `/table` call per
  dispatch under a k6 run would be throttled immediately, and the demo would
  depend on someone else's server being up.

### Haversine only
- Good: no dependency, no preparation, a few lines of code.
- Bad: abandons FR-18 and most of the innovation marks, and makes dispatch
  ranking wrong in exactly the cases where ranking matters. Kept as the
  fallback, not as the plan.
