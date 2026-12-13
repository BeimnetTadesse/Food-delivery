# forkly — Online Food Delivery Platform with Real-Time Tracking

Capstone project for **SWEG5021 Software Architecture and Design**.
Four-service microservices architecture with an Nginx API gateway, Redis-backed
caching and geospatial dispatch, authenticated real-time tracking, OSRM road
routing, and a containerised multi-replica deployment.

| | |
| --- | --- |
| Beimnet Tadesse (FTP0217/15) | Project Manager, Backend Services Lead |
| Abel Teferi (FTP0035/15) | Lead Architect, Documentation Lead |
| Bezawit Taye (FTP0284/15) | Frontend and Quality Assurance Lead |
| Abraham Shimels (FTP0074/15) | Infrastructure and Containerization Lead |

Supervisor: Dr. Hussien Seid

---

## Where the project stands

| Acceptance criterion (proposal §9) | State |
| --- | --- |
| 1. Service separation, no cross-service database coupling | **proven** |
| 2. Tracking privacy — 0 unauthorized handshakes, 0 cross-order leaks | **proven** — 20 positions received by the authorized customer, 0 by an unauthorized one |
| 3. Peak-load scalability — 200 VUs, p95 < 300 ms, < 1% errors | **not measured** — scripts ready, never run |
| 4. Dispatch and routing — OSRM polylines and ETAs | **proven** — road ETA 103 s against a 90 s straight line for the same two points |
| 5. Documentation completeness | **complete** |

Automated: 39 unit checks, 50 end-to-end checks across all three roles, all
green. The stack runs. What is left is the k6 measurement, a click-through of
the owner and rider screens, the final report and the deck.

---

## Quick start

You need Docker Desktop. Nothing else.

```bash
cp .env.example .env            # set JWT_SECRET and INTERNAL_KEY to anything long
docker compose up -d --build    # four services, Nginx, MongoDB, Redis
docker compose run --rm seed    # 20 restaurants, 200 dishes, 100 customers, 8 riders
```

Open **http://localhost**. Nothing else publishes a port — every service is
reachable only on the internal network, which is the point of having a gateway.

Password for every seeded account is `Password123`:

| Role | Email | What to try |
| --- | --- | --- |
| Customer | `customer@demo.et` | browse, order, watch the rider on the map |
| Restaurant owner | `owner@demo.et` | accept the order, advance it, mark a dish sold out |
| Rider | `rider@demo.et` | go online, accept a dispatch offer, take the OTP |

There are also `customer1..100@demo.et`, `rider1..8@demo.et` and
`owner1..20@demo.et`. **Riders only exist for dispatch while their browser is
open** — positions live in Redis and are written by the socket connection, so
sign two riders in from two browser profiles to see the ranking choose between
them.

The seeder prints `LOADTEST_USER_ID`; put it in `.env` or the rate limiter will
throttle the k6 run and hand you a wall of 429s.

---

## Things that will waste your afternoon if you don't know them

Read this section. Every line is something that already cost us hours.

**A code change does nothing until you rebuild.** Only `frontend/src` and
`index.html` are bind-mounted and hot-reload. Everything else — backend
controllers, `nginx.conf`, Dockerfiles, anything in `public/` — lives in the
image.

```bash
docker compose up -d --build <service>
```

**`environment:` in compose beats `env_file:`.** A variable set in a service's
`environment:` block cannot be overridden from `.env`. If a setting seems to be
ignored, check whether `docker-compose.yml` hardcodes it. Values that must be
overridable are written `${VAR:-default}`.

**Re-seeding invalidates live sessions.** The seeder deletes and recreates every
user, so a browser tab left open holds a valid JWT for a user that no longer
exists. The token still verifies — that is JWT statelessness, not a bug. Sign
out and in again after every re-seed.

**`docker compose run --rm e2e` starts the services itself**, and they need a few
seconds to reach MongoDB and Redis before they listen. The suite waits for
health now; if you write another script against the stack, wait too, or you will
get 502s and read them as broken features.

**Coordinates are `[longitude, latitude]`** in both Redis and MongoDB — GeoJSON
order, the opposite of how it is said aloud. Reversed, Addis Ababa lands in the
Indian Ocean.

**A restaurant with no pin cannot be dispatched for.** Scored dispatch ranks
riders by travel time to the restaurant, so order creation copies the shop's
`location` onto the sub-order as its pickup. No pin, no origin, no ranking. The
owner's form refuses to save without one and the service logs a warning if a
shop ends up without one anyway.

**If a value lives in two files, it will drift.** It cost us three separate
bugs: the menu categories (now one file, `services/restaurant-menu/categories.js`,
imported by both the model and the validator), `OSRM_URL`, and the
frontend/backend response shapes (now pinned by the OpenAPI files in `docs/api/`).

---

## Routing (OSRM)

Routing works without any setup — it falls back to a Haversine straight line,
tags the response `source: "haversine"`, and the map draws a dashed line with
the ETA labelled approximate. That is a deliberate, documented degradation
(ADR-005), not a failure.

For real road routes, either:

**A. Local graph (what the defense should use).** Self-contained, no internet
needed at the venue:

```bash
./scripts/prepare-osrm.sh        # ~135 MB download, then ~30-60 min of building
docker compose restart tracking-dispatch
```

It resumes if you interrupt it and skips steps already finished. Needs about
4 GB free in Docker.

**B. Public demo server (fine while the graph builds).** Proposal §7.1 allows
this explicitly. One line, no code change:

```bash
echo 'OSRM_URL=https://router.project-osrm.org' >> .env
docker compose up -d --force-recreate tracking-dispatch
```

It is a demo service whose usage policy forbids heavy use and which can be
offline at any time, so do not point load tests at it and switch back to
`http://osrm:5000` once the local graph exists.

Either way, the proof is in the end-to-end suite: the route line reports
`osrm` instead of `haversine`, with a longer, road-realistic ETA.

---

## Tests

```bash
npm install && npm test              # 39 unit checks, needs a local Redis on 6379
docker compose run --rm e2e          # 50 end-to-end checks against the running stack
```

| Suite | Proves |
| --- | --- |
| `tests/unit/wiring.test.js` | all 38 modules load; JWT, role gate and `x-internal-key` guards behave |
| `tests/unit/redis-layer.test.js` | cache-aside and invalidation, the GEOADD rider index, the checkpoint throttle, the OSRM fallback, the dispatch ranking formula |
| `tests/unit/socket-rules.test.js` | the three socket rules, including "20 positions emitted, 0 received by an unauthorized client" |
| `tests/e2e/full-flow.js` | all three roles end to end through the gateway: sign-in, browsing, ordering, splitting, dispatch, the atomic claim, live tracking isolation, OTP handoff, earnings |

The negative checks are the ones that matter. A suite that only proves the happy
path proves nothing about security, and the end-to-end suite deliberately tries
an unauthorized room subscribe, a customer on an owner route, an unauthenticated
request, a direct `/internal` call, a second claim on a taken assignment, and a
wrong OTP.

`tests/security/order-isolation.js` runs the isolation check on its own, for
showing live during the defense.

### Performance (acceptance criterion 3)

```bash
brew install k6
./tests/k6/compare.sh checkout       # ~15 min: scales order-payment 1 -> 2
./tests/k6/compare.sh browse         # scales restaurant-menu 1 -> 2
```

Runs the same scenario at one replica then two and prints requests/second, p95,
median and error rate side by side with a verdict against NFR-02 and NFR-03.
**The requests/second row is acceptance criterion 3** — that table belongs in
the report.

Run it on a quiet laptop with nothing else competing, and never while the OSRM
graph is building.

| Script | Path | Service it stresses |
| --- | --- | --- |
| `browse.js` | cached reads: city list, menu, search | `restaurant-menu` + Redis |
| `checkout.js` | authenticated writes: place order, read own orders | `order-payment` |

`checkout.js` writes tens of thousands of orders. Re-seed afterwards.

---

## Services

| Service | Port | Database | Owns |
| --- | --- | --- | --- |
| `user-auth` | 4001 | `users_db` | accounts, JWT issuance with the role claim, profile |
| `restaurant-menu` | 4002 | `menu_db` | shops, items, search, menu cache |
| `order-payment` | 4003 | `orders_db` | cart, order splitting, sandbox payment, OTP |
| `tracking-dispatch` | 4004 | `tracking_db` | sockets, rooms, rider positions, scored dispatch, routing |

Rules that must hold, and that the examiners will probe:

1. No service opens another service's database.
2. The only synchronous cross-service calls are `order-payment -> restaurant-menu`
   (`GET /internal/shops`) and `tracking-dispatch -> order-payment`
   (`GET /internal/orders/:id/parties`) for the room ACL.
3. The only asynchronous seam is Redis pub/sub between order-payment and
   tracking-dispatch.
4. `/internal/*` is never routed by Nginx and always requires `x-internal-key`.
5. `io.emit(...)` appears nowhere. Every emit targets a room.

Break one of these and the architecture claim goes with it, so they are asserted
in the tests rather than left as good intentions.

### Dispatch, in one paragraph

When an order goes Out for Delivery: `GEOSEARCH` finds riders within 5 km, any
rider already holding 2 deliveries is dropped, the first 10 are scored as
`travelTimeSeconds + 300 × activeOrders` using one OSRM `/table` call, and offers
go out in waves of 3 with a 20-second timeout. Acceptance is a single atomic
`findOneAndUpdate`, so two riders tapping at once cannot both win — one gets the
delivery, the other a 409. The upstream code broadcast to everyone in radius and
let the fastest tap win; the difference between that and this is the whole
innovation claim.

---

## Documentation

| | |
| --- | --- |
| `docs/srs/` | 20 functional and 16 non-functional requirements, ISO/IEC/IEEE 29148, with traceability |
| `docs/api/` | four OpenAPI 3.0 contracts, 42 endpoints, plus the Redis event contract |
| `docs/adr/` | six MADR decision records — decomposition, gateway, Redis, socket rooms, OSRM, adapters |
| `docs/c4/` | Context, Container and Component views (`.puml` + rendered PNG) |
| `docs/uml/` | Use Case, Class, four Sequence diagrams, Deployment |

When you change behaviour, change the contract in `docs/api/` in the same
commit. A frontend/backend shape mismatch fails silently and blanks a page with
no error on screen; the contracts exist so that cannot happen quietly.

---

## What this team built

The application layer builds on an open-source MERN food-ordering project, which
the supervisor approved on the condition that the work be substantially
customised. Licence and attribution are in [`NOTICE`](NOTICE); the architecture
below is this team's own.

Because the proposal says "from the ground up" (§3.2, §5.3, §6), the final
report's methodology section should state the actual starting point rather than
leave it to be discovered at the viva.

| Inherited | Built by this team |
| --- | --- |
| Auth, shop/menu CRUD, cart, order splitting, OTP handoff | Decomposition into four independently deployable services |
| Rider assignment by radius, first-accept-wins | Database-per-service (four logical databases) |
| React SPA, Leaflet map, owner dashboard | Nginx API gateway with WebSocket upgrade and replica balancing |
| | Redis: cache-aside menu cache, GEOADD rider index, cross-replica pub/sub, user-scoped rate limiting |
| | JWT-authenticated Socket.IO handshake and per-order room isolation, replacing a global broadcast |
| | Scored dispatch ranked by OSRM travel time and rider load |
| | OSRM road routing and ETA, with documented Haversine fallback |
| | Docker Compose deployment, health checks, two replicas |
| | Restaurant coordinates and map pin, dish availability, opening hours |
| | k6 performance evaluation, socket security tests, C4/UML/ADR documentation |

The previous real-time implementation is kept at
`services/tracking-dispatch/socket.legacy.js.REWRITE-ME` purely for the
before/after comparison in ADR-004; remove it before submission.

---

## Working together

One repository, one history. Branch per task, pull request into `main`, another
member reviews before merge — Appendix A of the PMP commits us to code review.

| Area | Lead | Paths |
| --- | --- | --- |
| Backend services | Beimnet | `services/*`, `shared/*` |
| Infrastructure | Abraham | `docker-compose.yml`, `gateway/`, `scripts/`, `osrm/` |
| Frontend and QA | Bezawit | `frontend/`, `tests/` |
| Architecture and docs | Abel | `docs/` |

Those are leads, not fences — review each other's areas.

## What is left

| Task | Owner |
| --- | --- |
| Both k6 runs via `compare.sh`, results into the report | Bezawit |
| Finish the local OSRM graph and switch `OSRM_URL` back | Abraham |
| Click-through of the owner and rider screens | Bezawit, Beimnet |
| Final architecture report and deck | Abel |
| Defense rehearsal with the live stack | all |
