# ADR-003: One Redis instance for four distinct jobs

- **Status:** accepted
- **Date:** 2026-12-13
- **Deciders:** Abraham Shimels, Beimnet Tadesse
- **Standard:** ISO/IEC/IEEE 42010:2022 · format MADR
- **Relates to:** FR-09, FR-16, FR-17, NFR-01, NFR-02, NFR-09, NFR-11

## Context and problem statement

Four separate problems surfaced during design, each with its own conventional
solution:

1. Catalog reads dominate traffic and hit MongoDB on every storefront load.
2. Rider positions arrive continuously; written straight to MongoDB they
   produce a sustained write load that competes with order transactions.
3. Room membership held in a replica's memory cannot be shared between
   replicas (see ADR-002).
4. An in-memory per-address rate limiter is wrong behind a gateway: every
   request appears to come from one address, and each replica counts separately.

Solving these with four different technologies would mean four things to run,
learn and explain on a nine-week schedule.

## Decision drivers

- p95 under 300 ms at 200 virtual users (NFR-02)
- Position writes must not contend with order writes
- Cross-replica broadcast without session affinity (NFR-11)
- Per-user, cluster-wide rate limiting (NFR-09)
- Minimum number of moving parts on a laptop

## Considered options

1. **Four specialised technologies** — Memcached for the cache, MongoDB
   `2dsphere` for geospatial queries, RabbitMQ or NATS for pub/sub, a database
   counter for limits.
2. **MongoDB for everything**, tuned with indexes and a TTL collection.
3. **One Redis instance serving all four**, with MongoDB as the system of record.

## Decision outcome

Chosen: **option 3**. One Redis container does four jobs:

**Cache-aside catalog reads.** Keys `menu:shop:<id>`, `shops:city:<city>`,
`items:city:<city>` at 60 s, `search:<city>:<query>` at 30 s. Every write to a
restaurant or item purges the affected keys. Search uses a short TTL instead of
explicit purging because the key space is unbounded; thirty seconds of staleness
on a search result is acceptable, and saying so is cheaper than a key scan.

**Live rider positions.** `GEOADD riders:live` on every report, and
`GEOSEARCH … BYRADIUS 5 km ASC` for dispatch. MongoDB keeps a durable copy but
only as a checkpoint, written at most once every 15 seconds per rider. The
throttle is a single `SET ckpt:<rider> NX EX 15`: the first report in each
window gets the lock and writes through, the rest skip. One Redis round trip
replaces up to three MongoDB writes a minute per rider.

**Pub/sub.** Both the Socket.IO adapter (ADR-002) and the domain event bus
between Order and Tracking (`order.placed`, `order.status_changed`,
`order.out_for_delivery`, `order.delivered`, `assignment.accepted`).

**Rate limiting.** `rate-limit-redis` keyed on the user identifier from the
token, mounted after authentication, so the counter is shared by every replica
and attributed to a person rather than an address.

## Consequences

**Good**

- The hot read path — a restaurant's menu — is served from memory, which is
  what makes the latency target reachable at 200 virtual users.
- Position writes are decoupled from the transactional database.
- One technology, one container, one client library for all four jobs; the team
  learns one thing well instead of four things badly.
- The four uses are separately demonstrable to the panel, which maps cleanly
  onto Objective 5.

**Accepted costs**

- Redis is a single point of failure for real-time delivery and for the rate
  limiter. With `appendonly no` the cache and the position index are volatile:
  after a restart the catalog refills on first read, and rider positions refill
  on the next report — at most five seconds of blindness. Both are acceptable
  because MongoDB remains the system of record for everything durable.
- Up to 60 seconds of catalog staleness on a change that misses invalidation.
  Mitigated by purging on every write path and by the short TTL.
- Up to 15 seconds of position loss if both Redis and a replica fail together.
  Riders report every 5 seconds, so the gap closes quickly.

**Follow-up**

- The cache must be measured, not assumed. The k6 run should be taken with
  caching enabled and again with a TTL of zero, and both numbers reported: the
  difference is the evidence that this decision was worth making.

## Pros and cons of the other options

### Four specialised technologies
- Good: each tool is the best in class for its job.
- Bad: four containers, four client libraries, four failure modes and four
  things to explain at the defense. Nothing in the acceptance criteria rewards
  it.

### MongoDB for everything
- Good: no new technology; `2dsphere` with `$near` genuinely works, and the
  upstream code used exactly that.
- Bad: it puts the highest-frequency write load and the highest-frequency read
  load on the same instance that handles order transactions — the contention
  problem named in proposal §2.2. MongoDB also offers no equivalent of the
  Socket.IO adapter, so option 2 would still need pub/sub from somewhere.
