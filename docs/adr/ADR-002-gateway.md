# ADR-002: Nginx as the single entry point, with round-robin balancing and no session affinity

- **Status:** accepted
- **Date:** 2026-12-13
- **Deciders:** Abraham Shimels, Beimnet Tadesse
- **Standard:** ISO/IEC/IEEE 42010:2022 · format MADR
- **Relates to:** NFR-08, NFR-11, NFR-14; risk R3
- **Supersedes:** the `ip_hash` mitigation named in proposal §8

## Context and problem statement

Four services and a web client need one address. The client must not know how
many services exist or on which port each listens, and internal endpoints must
not be reachable from outside at all. Two services run as two replicas, so
something has to distribute requests across them.

Long-lived WebSocket connections complicate this. The usual advice for
Socket.IO behind a load balancer is to pin each client to one backend with
`ip_hash`, and that is what our own risk register (R3) prescribed when we wrote
the proposal. We revisited it once the Redis adapter was in place.

## Decision drivers

- Exactly one published port (NFR-14)
- `/internal/*` unreachable from outside (NFR-08)
- A broadcast from one replica must reach clients on another (NFR-11)
- Session affinity concentrates load unevenly, and every client behind one NAT
  gateway — a campus network, a mobile carrier — lands on the same replica

## Considered options

1. **Nginx with `ip_hash` affinity**, as the proposal's risk register planned.
2. **Nginx with default round-robin, plus the Socket.IO Redis adapter.**
3. **Traefik** with Docker label-based service discovery.
4. **No gateway**; the client addresses each service directly with CORS.

## Decision outcome

Chosen: **option 2** — Nginx with default round-robin and the
`@socket.io/redis-adapter` sharing room membership between replicas.

Affinity solves the symptom by guaranteeing that a client always reaches the
replica holding its room state. The adapter removes the cause: room membership
lives in Redis, every replica can serve every client, and no pinning is needed.
Removing affinity also removes its failure mode, which matters here because
Ethiopian campus and mobile networks put many users behind one address — exactly
the case `ip_hash` handles worst.

The configuration carries three things that are easy to omit and painful to
diagnose:

- `proxy_set_header Upgrade` / `Connection "upgrade"` with HTTP/1.1 on the
  `/socket.io/` location — without them the transport silently degrades to
  long-polling and live tracking stutters;
- `proxy_read_timeout 3600s`, so idle sockets are not reaped mid-delivery;
- `X-Forwarded-For` on every location, so the services see the real client
  address rather than the gateway's.

`/internal/*` has no `location` block, so it is unroutable from outside
regardless of what the services expose.

## Consequences

**Good**

- Even load distribution; one replica cannot be overloaded by a shared address.
- A replica can be restarted without disconnecting a specific set of users
  permanently.
- Only port 80 is published; `docker compose ps` shows no other host binding.

**Accepted costs**

- Redis becomes load-bearing for real-time delivery, not just caching. If Redis
  stops, broadcasts stop. We accept this because Redis is already required for
  the geospatial index and the rate limiter, so it is not a new dependency.
- Every emit crosses Redis, which adds a small latency. Measured informally at
  well under the 1 second NFR-04 budget.

**Follow-up**

- This ADR records a documented departure from the proposal's risk register.
  It must be mentioned in the final report so the deviation is visible rather
  than looking like an oversight.

## Pros and cons of the other options

### Nginx with `ip_hash`
- Good: matches the proposal as written; works without Redis pub/sub.
- Bad: uneven load, pathological behaviour behind shared NAT, and it would
  still be required *in addition* to the adapter once more than one replica
  serves the same room. It treats the symptom.

### Traefik
- Good: automatic service discovery from Docker labels, less static config.
- Bad: another technology for the team to learn in week six, and the proposal
  names Nginx. No benefit at four fixed services.

### No gateway
- Good: nothing to configure.
- Bad: fails Objective 1 and NFR-14, exposes internal endpoints, and forces
  cross-origin cookies with `SameSite=None`, which is strictly worse for
  security than the same-origin arrangement we ended up with.
