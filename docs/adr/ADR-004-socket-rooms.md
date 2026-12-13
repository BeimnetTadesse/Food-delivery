# ADR-004: Authenticate the WebSocket handshake and scope positions to per-order rooms

- **Status:** accepted
- **Date:** 2026-12-13
- **Deciders:** Beimnet Tadesse, Abraham Shimels, Abel Teferi
- **Standard:** ISO/IEC/IEEE 42010:2022 · format MADR
- **Relates to:** FR-14, FR-15, FR-16, NFR-05, NFR-06; proposal §9 criterion 2

## Context and problem statement

Rider coordinates are personal data about a working person, streamed
continuously for the length of a delivery. The question is who may receive
them, and how that is enforced.

The baseline implementation we started from answers both badly. It broadcasts
every position with `io.emit`, so every signed-in client on the platform
receives the live coordinates of every rider — not an edge case, the normal
path. It also establishes identity from an `identity` event carrying a
client-supplied user id, with no verification, so a rider id typed into a
browser console is accepted and can be used to write that rider's position.

Together these are not a leak but a tracking surface: anyone with an account
can follow every rider in the city in real time. Proposal §9 criterion 2
requires the opposite, measured at zero.

## Decision drivers

- Zero position disclosures to unauthorized clients, demonstrably (NFR-05)
- Identity must not be assertable by the client (FR-14)
- Authorization must fail closed (NFR-06)
- The check runs on every room join, so it cannot be expensive
- The control must be demonstrable in a defense, not merely claimed

## Considered options

1. **Keep the global broadcast, filter in the browser** — send everything, let
   each client display only its own rider.
2. **One room per user**, with the server emitting to the customer, the owner
   and the rider individually.
3. **One room per order**, joined only after a server-side authorization check,
   with identity taken from a JWT verified on the handshake.
4. **A signed per-order subscription token** issued by the Order service and
   presented when joining.

## Decision outcome

Chosen: **option 3**. Three rules, and the implementation follows from them:

1. **The handshake authenticates.** `io.use()` parses the HttpOnly cookie off
   the upgrade request and verifies the JWT before any event handler is
   reachable. There is no `identity` event; the client never states who it is.
2. **The server decides membership.** `subscribe:order` triggers a server-side
   check that the caller is that order's customer, an owner of one of its
   sub-orders, or its assigned rider. The rider case is answered from the
   tracking service's own database; the other two from the Order service's
   internal endpoint, cached in Redis for 60 seconds against reconnect storms.
   Any failure returns false.
3. **Positions go only to the rider's own orders.** The rider id is read from
   `socket.data`, populated from the token — a `deliveryBoyId` in the payload is
   ignored. The handler looks up that rider's active orders and emits into each
   one's room. `io.emit` appears nowhere in the file, and a test asserts it.

The room is also closed when the order is delivered: every socket is removed
and the cached authorization is dropped, so location access is scoped to the
window in which it is needed rather than to the lifetime of the connection.

## Consequences

**Good**

- The criterion is measured, not asserted. `tests/unit/socket-rules.test.js`
  runs the real socket layer and reports *20 position reports emitted, 20
  received by the authorized customer, 0 received by an unauthorized one*, plus
  handshake rejection for a missing, malformed and wrongly-signed token, and
  rejection of a spoofed id in the payload.
- The same scenario is a 90-second live demonstration: two customers side by
  side, the rider moves, one map updates and the other does not.
- Because the token is an HttpOnly cookie read server-side from the upgrade
  request, page scripts cannot read or forge it.

**Accepted costs**

- A room join may cost one internal HTTP call. The 60-second Redis cache keeps
  this off the hot path, and the rider case needs no call at all.
- The database lookups are injected rather than imported directly, purely so
  the rules can be tested without a database. A small amount of indirection
  bought a verifiable security property, which we judged a good trade.
- A customer watching an order from two devices joins the room twice; both
  receive updates, which is intended.

**Follow-up**

- The live-stack version of this test (`tests/security/order-isolation.js`)
  must be run once the deployment is up, and its output kept for the report.

## Pros and cons of the other options

### Global broadcast, filter in the browser
- Good: no server work at all.
- Bad: the data has already left the server. A filter in the client is not an
  access control, and the network tab shows every rider's position. This is the
  baseline's behaviour and the reason this ADR exists.

### One room per user
- Good: simple, no per-order authorization.
- Bad: the server must still decide which users to emit to for a given order,
  so the authorization problem does not disappear — it moves into the emit path
  where it is harder to test. It also fans out to one room per party instead of
  one room per order.

### Signed per-order subscription token
- Good: no runtime call into the Order service; the token proves the grant.
- Bad: a second token lifecycle to issue, expire and revoke. Revocation is the
  hard part — an order reassigned to a different rider must invalidate the old
  rider's token immediately, which a 60-second cache gives us for free. Good
  design at a larger scale; too much machinery for this one.
