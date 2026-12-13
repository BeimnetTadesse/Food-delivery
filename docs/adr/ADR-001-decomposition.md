# ADR-001: Decompose by business capability into four services, with a logical database per service

- **Status:** accepted
- **Date:** 2026-12-13
- **Deciders:** Beimnet Tadesse, Abel Teferi, Bezawit Taye, Abraham Shimels
- **Standard:** ISO/IEC/IEEE 42010:2022 · format MADR
- **Relates to:** FR-03, NFR-08, NFR-10; proposal §9 criterion 1

## Context and problem statement

The platform must support three roles with sharply different load profiles.
Catalog browsing is read-heavy and bursty at mealtimes; ordering is
transactional and comparatively rare; rider position streaming is a continuous,
high-frequency write load on long-lived connections. A single process binds all
three to one memory footprint, one deployment and one failure domain, so the
only way to scale the socket layer is to replicate the catalog and the order
machinery with it [6], [7].

We had to decide how many services to run, where the boundaries fall, and how
far to carry data isolation on a nine-week schedule with four students and no
paid infrastructure.

## Decision drivers

- Objective 1 requires four separately deployable services behind a gateway
- Acceptance criterion 1 requires zero direct cross-service database coupling
- The socket layer must scale independently of the HTTP layer (NFR-11)
- Four developers need boundaries they can work behind without blocking
- Everything must run on a student laptop (NFR-16)

## Considered options

1. **Keep a modular monolith** with enforced internal module boundaries.
2. **Two services** — HTTP and real-time — split along the scaling seam only.
3. **Four services by business capability**, each with its own logical database
   on a shared MongoDB instance.
4. **Four services, four MongoDB instances**, full physical isolation.

## Decision outcome

Chosen: **option 3** — four services split by business capability (User and
Auth, Restaurant and Menu, Order and Payment, Tracking and Dispatch), each
connected to its own named database on one MongoDB container.

The boundaries follow the capabilities named in the proposal rather than
technical layers, so each one owns a coherent slice of the domain and can be
reasoned about alone. Isolation is enforced by three rules, verifiable by
inspection:

- a service's Mongoose models reference only collections in its own database;
- no Mongoose `ref` crosses a service boundary — a foreign identifier is stored
  as a bare `ObjectId` with a comment naming the owning database;
- cross-service data arrives either from a published `/internal` endpoint or
  from a Redis domain event, never from a second connection string.

Where a foreign value is needed on a hot path it is **snapshotted** at write
time instead of being fetched at read time. The clearest case is the restaurant
owner: it is copied onto the sub-order at checkout, so the ownership check in
`updateOrderStatus` is a local string comparison rather than a network call.

## Consequences

**Good**

- Each service scales, deploys and fails independently; only Order and Tracking
  are replicated, which is where the load is.
- The four work packages map one-to-one onto the four team members.
- Snapshotting removed the busiest cross-service call entirely: placing an
  order makes exactly one internal request regardless of how many restaurants
  are in the cart.

**Accepted costs**

- One MongoDB container is a shared failure domain. We accept this: the
  isolation we need for the course is logical, and four containers would cost
  roughly 1.5 GB of laptop memory for no architectural gain. Migrating to
  separate instances is a connection-string change per service.
- Snapshots can go stale. A restaurant renamed after an order is placed shows
  its old name on that order. For an order record this is arguably correct
  behaviour, so we did not add invalidation.
- Shared code (`shared/`) is copied into each image rather than published as a
  package. Crude, but it costs minutes instead of hours and no service depends
  on another service's release.

**Follow-up**

- The three isolation rules should be checked in review on every pull request;
  they are easy to break accidentally with a convenient `populate`.

## Pros and cons of the other options

### Modular monolith
- Good: simplest to build, no network between modules, one deployment.
- Bad: fails Objective 1 and acceptance criterion 1 outright. The course is
  about architecture; submitting a monolith with tidy folders does not
  demonstrate the learning outcome.

### Two services (HTTP + real-time)
- Good: captures the real scaling seam with a quarter of the integration work.
- Bad: leaves one service owning authentication, catalog and orders together —
  the same coupling problem at smaller scale, and only two work packages for
  four people.

### Four physical MongoDB instances
- Good: true isolation, closest to production practice.
- Bad: memory cost on the demonstration machines, four sets of credentials and
  backups, and no difference to any acceptance criterion. Rejected on cost, not
  on principle.
