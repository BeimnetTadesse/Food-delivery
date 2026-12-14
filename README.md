# forkly

An online food delivery platform with real-time rider tracking, built as a
four-service microservices system.

Three kinds of people use it. A **customer** browses restaurants, builds a cart
that may span several of them, pays online or on delivery, and watches their
rider move on a live map. A **restaurant owner** manages their menu and
advances orders through preparation. A **rider** receives dispatch offers,
delivers, and confirms the handoff with a one-time code.

Capstone project for SWEG5021 Software Architecture and Design.

---

## Architecture

Ten containers. Only the gateway publishes a port — every service is reachable
on the private Docker network alone, so there is no route from outside to any
of them.

| Container | Role |
| --- | --- |
| `gateway` | Nginx: one public address, routes by path, balances replicas |
| `user-auth` | accounts, JWT issuance with the role claim |
| `restaurant-menu` | shops, menu, search, Redis cache |
| `order-payment` ×2 | cart, multi-restaurant splitting, payment, OTP |
| `tracking-dispatch` ×2 | sockets, rider positions, scored dispatch, routing |
| `frontend` | React + Vite client for all three roles |
| `mongo` | four separate databases, one per service |
| `redis` | cache, geo index, event bus, rate limiting |
| `osrm` | road routing over an Ethiopian map extract |

### Why these four services

Split by **business capability**, not technical layer — so a change to ordering
touches one service rather than three. These four earn separate boundaries
because they behave differently under load:

| Service | Load pattern | Needs |
| --- | --- | --- |
| user-auth | low, you sign in once | nothing special |
| restaurant-menu | heavy reads, rare writes | caching |
| order-payment | moderate, transactional | correctness above all |
| tracking-dispatch | constant writes, open connections | independent scaling |

### How services may communicate

1. **No service opens another's database.** Four connection strings
   (`users_db`, `menu_db`, `orders_db`, `tracking_db`); a service was never
   given the others' addresses.
2. **Two synchronous calls in the whole system** — `order-payment →
   restaurant-menu` and `tracking-dispatch → order-payment`, both over
   `/internal` endpoints that Nginx never routes and that require
   `x-internal-key`.
3. **One asynchronous link**: Redis pub/sub. `order-payment` publishes
   `order.out_for_delivery` and returns; it never calls `tracking-dispatch`.
   Switch tracking off and orders are still placed — only the live map is lost.
4. **`io.emit(...)` appears nowhere.** Every emit targets one order's room.

The test suites assert all four.

### What the split cost

**No joins across services.** `populate()` throws once the data is separated.
The rule that replaces it: *snapshot facts about the past, ask for facts about
the present.* The price a customer paid is copied onto the order and frozen;
whether a restaurant is open is asked for when needed.

**No transactions across services.** An order and its dispatch assignment
cannot commit atomically, so event handlers are idempotent instead — a unique
index on `shopOrderId` makes a duplicated event a no-op.

**Honest trade-off:** at this scale a well-built monolith would have performed
just as well. Services were chosen for independent scaling, failure isolation
and parallel work, and the cost is paid in the two points above. Recorded in
ADR-001.

### Real-time tracking

The JWT is verified during the Socket.IO handshake, so identity comes from a
signed token and never from the client. Room membership is decided server-side
and fails closed. A rider's position is taken from their session, not from the
message payload. Rider coordinates live in a Redis geospatial index with a
throttled MongoDB checkpoint at most once every 15 seconds. The Socket.IO Redis
adapter shares room state across replicas, which is why no sticky sessions are
needed.

Measured: 20 positions emitted, 20 received by the authorised customer, 0 by an
unauthorised one.

### Dispatch

When an order goes out for delivery, riders within 5 km are found through the
Redis geo index, anyone already holding 2 deliveries is dropped, and the rest
are scored:

```
score = travelTimeSeconds + 300 × activeOrders
```

Travel time is real road time from one OSRM matrix call. Offers go out in waves
of 3 with a 20-second timeout. Acceptance is a single atomic
`findOneAndUpdate`, so two riders tapping at once cannot both win.

---

## Setup

You need Docker Desktop. Nothing else.

```bash
cp .env.example .env            # set JWT_SECRET and INTERNAL_KEY to any long strings
docker compose up -d --build
docker compose run --rm seed    # 20 restaurants, 200 dishes, 100 customers, 8 riders
```

Open **http://localhost**. Password for all seeded accounts is `Password123`:

| Role | Email |
| --- | --- |
| Customer | `customer@demo.et` |
| Owner | `owner@demo.et` |
| Rider | `rider@demo.et` |

### Running the delivery flow by hand

Dispatch only offers a delivery to riders within 5 km of the restaurant, and
the browser reports your real location — usually nowhere near the seeded data.
So put a restaurant where you are:

```bash
docker compose run --rm -e DEMO_LAT=<your lat> -e DEMO_LON=<your lon> demo
```

That creates a restaurant, a rider and a customer at one coordinate and prints
three logins. Safe to re-run; it clears the previous run's orders.

**Each role needs its own browser profile.** Tabs in one profile share a cookie
jar, so signing in as a second role silently replaces the first. Use a normal
window, a private window, and a second profile.

Then: rider signs in and leaves the page open (that *is* being online) →
customer orders → owner sets Preparing, then Out for Delivery → the offer
reaches the rider → accept → both maps go live → rider sends the code, customer
reads it out, rider enters it → Delivered.

The one-time code prints to the log, not the screen:

```bash
docker compose logs --tail 50 order-payment | grep OTP
```

### Things that will waste your afternoon

**A code change does nothing until you rebuild.** Only `frontend/src` and
`index.html` hot-reload. Backend code, `nginx.conf` and anything in `public/`
are baked into the image: `docker compose up -d --build <service>`.

**`environment:` in compose beats `env_file:`.** A variable hardcoded in a
service's `environment:` block cannot be overridden from `.env`. Anything that
must be overridable is written `${VAR:-default}`.

**Re-seeding invalidates open sessions.** Every user is recreated, so a browser
tab holds a token for a user that no longer exists. Sign out and in again.

**Coordinates are `[longitude, latitude]`** — GeoJSON order, the opposite of
how it is said aloud.

**A restaurant with no map pin cannot be dispatched for.** Order creation
copies the shop's coordinates onto the order as its pickup point.

---

## Payments

`shared/payment.js` is an adapter with three implementations behind one
interface. `PAYMENT_PROVIDER` in `.env` chooses:

| Value | Behaviour |
| --- | --- |
| `mock` *(default)* | no keys, works offline, settles inline — **tested** |
| `chapa` | Ethiopian gateway: redirects to Chapa, returns to `/payment-return`, verified server-side — **implemented, never executed** |
| `razorpay` | from the upstream baseline, unused and untested |

> The Chapa path has not been run once. No API key has been issued, so
> `PAYMENT_PROVIDER` is still `mock` and every line of the Chapa branch is
> unexecuted code. It is written against the documented initialize/verify
> endpoints and it parses; that is all that can be claimed today.

For Chapa, take a test secret key from dashboard.chapa.co → Settings → API (it
starts `CHASECK_TEST-`), then set `PAYMENT_PROVIDER=chapa` and
`CHAPA_SECRET_KEY=...` and recreate `order-payment`.

The browser never asserts that payment happened — it carries only an order id,
and the server verifies against the transaction reference it generated itself.
Cash on delivery needs no configuration.

---

## Routing

Routing works with no setup: it falls back to a Haversine straight line, tags
the response `source: "haversine"`, and the map draws it dashed with the ETA
marked approximate (ADR-005).

For real road routes, build the local graph —

```bash
./scripts/prepare-osrm.sh        # ~135 MB download, then ~30-60 min
docker compose restart tracking-dispatch
```

— or set `OSRM_URL=https://router.project-osrm.org` while it builds. That
server's usage policy forbids heavy use and it can be offline, so never point
load tests at it.

---

## Tests

```bash
npm install && npm test        # 39 unit checks (needs a local Redis on 6379)
docker compose run --rm e2e    # 51 end-to-end checks against the running stack
```

The end-to-end suite drives all three roles through the gateway. The negative
checks matter most: unauthorised room access, a customer on an owner route, a
direct `/internal` call, a second claim on a taken assignment, a wrong code.

```bash
./tests/k6/compare.sh checkout   # scales order-payment 1 -> 2
./tests/k6/compare.sh browse     # scales restaurant-menu 1 -> 2
```

Prints requests/second, p95, median and error rate side by side.

---

## Status

| Acceptance criterion | State |
| --- | --- |
| 1. Service separation, no cross-service database coupling | **proven** |
| 2. Tracking privacy — 0 unauthorised handshakes, 0 cross-order leaks | **proven** — 20 received by the authorised customer, 0 by an unauthorised one |
| 3. Peak-load scalability — 200 VUs, p95 < 300 ms, < 1% errors | **not measured** — scripts ready, never run |
| 4. Dispatch and routing — OSRM polylines and ETAs | **proven** — road ETA 103 s against a 90 s straight line |
| 5. Documentation completeness | **complete** |

### What is verified, and how

**Proven by the automated suites** (39 unit + 51 end-to-end checks, all green):
service separation with no cross-database access; JWT handshake and role gates;
the menu cache (second read in 3 ms); order placement, multi-restaurant
splitting and snapshotting; the dispatch offer and the atomic claim (a second
rider gets 409); per-order room isolation (20 positions received by the
authorised customer, 0 by an unauthorised one); OTP handoff including rejection
of a wrong code; `/internal` unreachable through the gateway.

**Verified by hand**, in a browser, by driving all three roles: order placed →
owner notified live with no refresh → Out for Delivery → offer reaches the
rider → accepted → one-time code → Delivered. Real OSRM routing confirmed in
the same run (road ETA 103 s against a 90 s straight line).

**Built but not yet verified** — the code exists and parses, nothing has
exercised it:

| Feature | Why it is unverified |
| --- | --- |
| Chapa payments | no API key issued; the provider has never been switched on |
| Live rider map, owner and customer views | the handoff was tested, the map was not watched end to end |
| Dish availability toggle, opening hours | added late, never clicked |
| Restaurant map pin on the owner form | restaurants so far were created by the seeder, not the form |
| Client-side role guards and the landing page session fix | written after the last manual pass |

**Not measured:** k6 load testing. NFR-01 (200 virtual users), NFR-02
(p95 < 300 ms), NFR-03 (< 1% errors) and acceptance criterion 3 all depend on
it. The scripts are written and have never been run.

### Still to do

- Run both k6 comparisons and put the results in the report
- Click through the five unverified features above
- Get a Chapa test key and exercise the online payment path, or state plainly
  in the report that it is implemented but unproven
- Finish the local OSRM graph and switch `OSRM_URL` back to `http://osrm:5000`
- Final architecture report and presentation deck
- Defense rehearsal against the live stack

---

## Documentation

| | |
| --- | --- |
| `docs/srs/` | 20 functional, 16 non-functional requirements (ISO 29148) |
| `docs/api/` | four OpenAPI contracts, 42 endpoints, plus the event contract |
| `docs/adr/` | six decision records (MADR) |
| `docs/c4/` | Context, Container, Component views |
| `docs/uml/` | Use Case, Class, four Sequence, Deployment |

Change behaviour and change the contract in `docs/api/` in the same commit — a
shape mismatch between frontend and backend fails silently.

Licence and attribution for the open-source baseline: [`NOTICE`](NOTICE).
