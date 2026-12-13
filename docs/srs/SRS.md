# Software Requirements Specification (subset)

**Online Food Delivery Platform with Real-Time Tracking**
SWEG5021 Capstone · Structured under ISO/IEC/IEEE 29148:2018

| | |
| --- | --- |
| Version | 1.0 |
| Date | 12 December 2026 |
| Authors | Abel Teferi, Beimnet Tadesse, Bezawit Taye, Abraham Shimels |
| Supervisor | Dr. Hussien Seid |
| Status | Baselined |

---

## 1. Scope

This document specifies the functional and non-functional requirements for the
four-service online food delivery platform described in the project proposal
(§4.1) and Project Management Plan (§1.3.1). It is a subset: it covers the
capabilities that are verified before final submission, and excludes the
out-of-scope items listed in proposal §4.2.

### 1.1 Actors

| Actor | Description |
| --- | --- |
| Customer | Browses restaurants, places and pays for orders, tracks delivery |
| Restaurant owner | Manages one restaurant and its menu, advances order status |
| Rider | Accepts delivery offers, reports position, confirms handoff by OTP |
| Operator | Deploys and monitors the system (team members during the project) |

### 1.2 Conventions

Each requirement uses **shall** for a binding obligation. Every requirement
carries a verification method: **T** test (automated), **D** demonstration,
**I** inspection, **A** analysis. Traceability to the proposal's specific
objectives (§3.2, numbered O1–O6) is given per requirement.

---

## 2. Functional requirements

### 2.1 User and authentication

**FR-01 — Registration.**
The system shall allow a visitor to register with full name, email, mobile
number, password and one role from {customer, restaurant owner, rider}, and
shall reject an email already registered.
*Source:* O2 · *Verification:* T (`wiring.test.js`), D

**FR-02 — Authentication and role claim.**
On successful sign-in the system shall issue a signed JSON Web Token containing
the user identifier and the user role, and shall deliver it in an HttpOnly
cookie scoped to the gateway origin.
*Rationale:* the role claim is what allows each service to authorize locally
rather than calling the user service on every request (see ADR-001).
*Source:* O2 · *Verification:* T (`wiring.test.js`: "the role claim travels in
the JWT and reaches the handler")

**FR-03 — Role-based access control.**
Each service shall reject a request to an endpoint whose required role does not
match the role claim in the caller's token, with HTTP 403, before performing any
database access.
*Source:* O2 · *Verification:* T (`wiring.test.js`), I

**FR-04 — Password reset by one-time code.**
The system shall allow a registered user to reset a forgotten password by
requesting a six-digit code, which shall expire 5 minutes after issue and shall
be usable once.
*Source:* O2 · *Verification:* D

**FR-05 — Profile management.**
A signed-in user shall be able to read and update their own full name and mobile
number, and change their password by supplying the current one.
*Source:* O2 · *Verification:* D

### 2.2 Restaurant and menu

**FR-06 — Restaurant management.**
A restaurant owner shall be able to create and edit exactly one restaurant
record comprising name, image, city, state, street address and geographic
coordinates.
*Source:* O2 · *Verification:* D

**FR-07 — Menu item management.**
A restaurant owner shall be able to create, edit and delete menu items belonging
to their own restaurant, each with name, image, category, food type and price,
and shall be refused access to items belonging to any other restaurant.
*Source:* O2 · *Verification:* T, D

**FR-08 — Catalog browsing.**
The system shall allow any visitor, signed in or not, to list restaurants in a
named city, list the items of a named restaurant, and search items by name or
category within a city.
*Source:* O2 · *Verification:* T (k6 load script exercises all three), D

**FR-09 — Menu read caching.**
The system shall serve catalog reads from a Redis cache using a cache-aside
strategy with a time-to-live of 60 seconds, and shall invalidate the affected
cache entries on every create, update or delete of a restaurant or item.
*Source:* O2 · *Verification:* T (`redis-layer.test.js`)

### 2.3 Ordering and payment

**FR-10 — Cart and multi-restaurant order splitting.**
When a customer places an order containing items from more than one restaurant,
the system shall record a single order with one sub-order per restaurant, each
carrying its own subtotal, status and assigned rider.
*Source:* O2 · *Verification:* D

**FR-11 — Sandbox payment.**
The system shall support cash on delivery and an online payment path executed
against a sandbox or simulated provider, and shall mark an order paid only after
the provider reports the payment captured.
*Source:* O2 · *Verification:* T (`wiring.test.js`), D

**FR-12 — Order status progression.**
A restaurant owner shall be able to advance their own sub-order through the
states Pending → Preparing → Out for Delivery → Delivered, and shall be refused
access to a sub-order they do not own.
*Source:* O2 · *Verification:* T, D

**FR-13 — OTP delivery handoff.**
Before completing a delivery the assigned rider shall request a six-digit code,
which the system shall deliver to the customer, expire 5 minutes after issue,
and accept only from the rider assigned to that sub-order; a correct code shall
mark the sub-order Delivered.
*Source:* O2 · *Verification:* D

### 2.4 Tracking and dispatch

**FR-14 — Authenticated real-time connection.**
The system shall verify a JSON Web Token presented on the WebSocket handshake
and shall reject any connection without a valid token. The system shall not
accept a client-supplied identity at any point in the connection lifetime.
*Source:* O3 · *Verification:* T (`socket-rules.test.js`)

**FR-15 — Per-order room isolation.**
The system shall admit a client to the real-time channel of an order only after
confirming, server-side, that the client is that order's customer, an owner of
one of its sub-orders, or its assigned rider.
*Source:* O3 · *Verification:* T (`socket-rules.test.js`)

**FR-16 — Rider position reporting.**
A rider client shall report its position at most once every 5 seconds; the
system shall attribute each report to the rider identified by the connection's
token, shall store it in a Redis geospatial index, and shall write a durable
checkpoint at most once every 15 seconds per rider.
*Source:* O3 · *Verification:* T (`socket-rules.test.js`, `redis-layer.test.js`)

**FR-17 — Scored rider dispatch.**
When a sub-order becomes Out for Delivery the system shall identify riders
within 5 km of the pickup point, exclude riders already holding two active
deliveries, rank the remainder by estimated road travel time plus a penalty
proportional to active order count, and offer the delivery to the three
best-ranked riders for 20 seconds before offering the next three.
*Source:* O4 · *Verification:* T (`redis-layer.test.js`), D

**FR-18 — Road route and arrival estimate.**
The system shall display the rider's road-following route to the delivery
address on an interactive map together with an estimated time of arrival,
refreshed as the rider moves.
*Source:* O4 · *Verification:* D

**FR-19 — Degraded routing.**
Where the routing engine is unavailable, the system shall fall back to
straight-line distance and a constant assumed speed, and shall mark the
displayed estimate as approximate rather than failing the request.
*Source:* O4, risk R5 · *Verification:* T (`redis-layer.test.js`)

**FR-20 — Rider workload views.**
A rider shall be able to list the offers currently open to them, the delivery
they are currently carrying, and a summary of the deliveries they have completed
today with the associated earnings.
*Source:* O4 · *Verification:* D

---

## 3. Non-functional requirements

### 3.1 Performance

**NFR-01 — Concurrency.**
The system shall sustain at least 200 concurrent virtual users in a k6 load
test against the containerised deployment.
*Source:* O5 · *Verification:* T (k6)

**NFR-02 — Latency.**
Under the NFR-01 load, the 95th-percentile HTTP response time shall be below
300 milliseconds.
*Source:* O5 · *Verification:* T (k6 threshold `http_req_duration: p(95)<300`)

**NFR-03 — Error rate.**
Under the NFR-01 load, fewer than 1% of HTTP requests shall fail.
*Source:* O5 · *Verification:* T (k6 threshold `http_req_failed: rate<0.01`)

**NFR-04 — Real-time update latency.**
A rider position report shall reach every authorized subscriber of that order
within 1 second of receipt under nominal load.
*Source:* O3 · *Verification:* D

### 3.2 Security and privacy

**NFR-05 — Location confidentiality.**
No client shall receive a position report for an order it is not authorized to
view. The number of such disclosures observed during verification shall be zero.
*Source:* O3, proposal §9 criterion 2 · *Verification:* T
(`socket-rules.test.js`: 20 reports emitted, 0 received by an unauthorized
client)

**NFR-06 — Fail-closed authorization.**
Where an authorization decision cannot be reached — an unreachable dependency, a
malformed token, an unrecognised role — the system shall deny access.
*Source:* O3 · *Verification:* I, T

**NFR-07 — Credential handling.**
The system shall store passwords only as bcrypt hashes, shall never return a
password hash or a one-time code in an API response, and shall hold the
authentication token in an HttpOnly cookie inaccessible to page scripts.
*Source:* O2 · *Verification:* I

**NFR-08 — Internal endpoint isolation.**
Service-to-service endpoints shall require a shared internal key, shall not be
routed by the public gateway, and shall not be reachable with an end-user token.
*Source:* O1 · *Verification:* T (`wiring.test.js`)

**NFR-09 — Request rate limiting.**
The system shall limit requests per authenticated user rather than per source
address, and the limit shall be enforced consistently across all replicas of a
service.
*Rationale:* an address-based in-memory limiter is both ineffective behind a
gateway and unfair to users sharing a NAT gateway (proposal §2.2).
*Source:* O4 · *Verification:* I, D

### 3.3 Architecture and maintainability

**NFR-10 — Service independence.**
Each service shall own exactly one logical database and shall not read or write
another service's collections. Cross-service data shall be obtained through a
published interface or a domain event.
*Source:* O1, proposal §9 criterion 1 · *Verification:* I (model ownership and
connection strings), A

**NFR-11 — Horizontal scalability of real-time state.**
Real-time channel membership shall be shared between replicas so that a message
published by one replica reaches subscribers connected to any other, without
requiring session affinity at the gateway.
*Source:* O3, risk R3 · *Verification:* D (multi-replica broadcast check)

**NFR-12 — External provider substitution.**
Every external provider — payment, notification, image storage, routing — shall
be reached through an adapter with a local simulated mode selectable by
configuration, so that the system runs and demonstrates with no third-party
credentials.
*Source:* risk R4 · *Verification:* T (`wiring.test.js`), I

**NFR-13 — Operational observability.**
Every service shall expose a health endpoint reporting its own identity, the
replica answering, and the reachability of its database and cache.
*Source:* O4 · *Verification:* D

### 3.4 Portability and constraints

**NFR-14 — Containerised deployment.**
The complete system shall start from a single orchestration command on a
developer workstation, publishing exactly one port.
*Source:* O4 · *Verification:* D

**NFR-15 — Zero mandatory cost.**
The system shall depend only on open-source software and free tiers; no paid
service shall be required to build, run, test or demonstrate it.
*Source:* proposal §7.2 · *Verification:* I

**NFR-16 — Resource footprint.**
The routing engine shall use a regional map extract rather than a continental or
planetary one, so that the full system runs within the memory available on a
student laptop.
*Source:* risk R5 · *Verification:* A, D

---

## 4. Traceability

### 4.1 Requirements to objectives

| Objective (proposal §3.2) | Requirements |
| --- | --- |
| O1 — contracts, diagrams, ADRs, service boundaries | NFR-08, NFR-10 |
| O2 — user/auth, restaurant/menu, order/payment services and UI | FR-01…FR-13, NFR-07 |
| O3 — tracking service, authenticated sockets, room isolation | FR-14…FR-16, NFR-04…NFR-06, NFR-11 |
| O4 — rider portal, map, OSRM, dispatch, rate limiting, replicas | FR-17…FR-20, NFR-09, NFR-13, NFR-14 |
| O5 — integration and load testing | NFR-01, NFR-02, NFR-03 |
| O6 — report, deck, defense | — (process, not product) |

### 4.2 Acceptance criteria to requirements

The five acceptance criteria in proposal §9 decompose as:

| Criterion | Requirements | Current evidence |
| --- | --- | --- |
| 1 Service separation, no cross-service DB coupling | NFR-10, NFR-08 | NFR-08 verified by test; NFR-10 by inspection |
| 2 Tracking security and privacy | FR-14, FR-15, NFR-05, NFR-06 | verified: 11 checks, 20 reports emitted / 0 leaked |
| 3 Peak-load scalability | NFR-01, NFR-02, NFR-03, NFR-11 | **not yet measured** |
| 4 Dispatch and routing accuracy | FR-17, FR-18, FR-19 | FR-17 and FR-19 verified by test; FR-18 not yet demonstrated |
| 5 Documentation completeness | this document, the ADRs, C4 and UML sets | in progress |

### 4.3 Requirements verified by automated test

| Suite | Requirements covered |
| --- | --- |
| `tests/unit/wiring.test.js` | FR-01, FR-02, FR-03, FR-11, NFR-08, NFR-12 |
| `tests/unit/redis-layer.test.js` | FR-09, FR-16, FR-17, FR-19 |
| `tests/unit/socket-rules.test.js` | FR-14, FR-15, FR-16, NFR-05, NFR-06 |
| `tests/security/order-isolation.js` | FR-14, FR-15, NFR-05 (against the live stack) |
| `tests/k6/load.js` | NFR-01, NFR-02, NFR-03 |

Requirements with no automated coverage — FR-04, FR-05, FR-06, FR-10, FR-13,
FR-18, FR-20, NFR-04, NFR-09, NFR-11, NFR-13, NFR-14 — are verified by
demonstration during the defense and recorded in the test report.
