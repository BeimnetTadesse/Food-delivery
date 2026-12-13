# Event and socket contract

Two asynchronous surfaces sit alongside the four REST contracts. Both are part
of the frozen baseline (risk R2).

## 1. Redis pub/sub — between services

Channel names are constants in `shared/events.js`. Payloads are JSON. No
service subscribes to its own publications.

| Channel | Published by | Consumed by | Payload |
| --- | --- | --- | --- |
| `order.placed` | order-payment | tracking-dispatch | `{ orderId, customerId, paymentMethod, payment, deliveryAddress, createdAt, shopOrders[] }` |
| `order.status_changed` | order-payment | tracking-dispatch | `{ orderId, shopOrderId, shopId, status, customerId, otpIssued? }` |
| `order.out_for_delivery` | order-payment | tracking-dispatch | `{ orderId, shopOrderId, shopId, shopName, items[], subtotal, pickup{lat,lon}, dropoff{lat,lon,text} }` |
| `order.delivered` | order-payment | tracking-dispatch | `{ orderId, shopOrderId, shopId, riderId, customerId, ownerId, subtotal, deliveredAt }` |
| `assignment.accepted` | tracking-dispatch | order-payment | `{ orderId, shopOrderId, riderId, assignmentId }` |

**Delivery semantics.** Redis pub/sub is at-most-once and has no replay: a
message published while a subscriber is restarting is lost. Two consequences
are handled explicitly:

- `order.out_for_delivery` is made idempotent by a unique index on
  `shopOrderId` in `tracking_db`, so a duplicate event cannot create a second
  assignment.
- A lost event leaves an order with no rider. The owner can re-trigger dispatch
  by setting the status again. A durable stream would remove this; it is
  recorded as a known limitation rather than hidden.

## 2. Socket.IO — between the browser and tracking-dispatch

Path `/socket.io`, proxied by the gateway with the HTTP/1.1 upgrade headers.
Room membership is shared across replicas by the Redis adapter, so no session
affinity is needed (ADR-002).

### Connection

The handshake carries the `token` cookie. The server verifies the JWT and
populates the connection's identity from it. A missing, malformed or
wrongly-signed token is rejected with `unauthorized` before any handler is
reachable. **There is no identity event: the client never states who it is.**

On connection the socket joins `user:<userId>` automatically.

### Rooms

| Room | Members |
| --- | --- |
| `user:<userId>` | that one user's connections |
| `order:<orderId>` | the order's customer, the owners of its sub-orders, its assigned rider |

### Client → server

| Event | Payload | Acknowledgement | Rules |
| --- | --- | --- | --- |
| `subscribe:order` | `orderId` | `{ ok: boolean }` | The server authorizes before joining (FR-15). Denied → `{ ok: false }`, no join, nothing received. |
| `unsubscribe:order` | `orderId` | — | Leaves the room. |
| `location:update` | `{ latitude, longitude }` | — | Riders only. The rider id is taken from the token; a `deliveryBoyId` in the payload is **ignored**. Non-finite coordinates are dropped. Clients send at most one every 5 s (FR-16). |

### Server → client

| Event | Room | Payload |
| --- | --- | --- |
| `order:new` | `user:<ownerId>` | the owner's own sub-order only |
| `order:status` | `order:<id>` and `user:<customerId>` | `{ orderId, shopOrderId, shopId, status, otpIssued? }` |
| `assignment:offered` | `user:<riderId>` | `{ assignmentId, orderId, shopName, subtotal, items, pickup, dropoff, etaToPickupSeconds, expiresInMs }` |
| `assignment:accepted` | `order:<id>` | `{ orderId, rider: { id, fullName, mobile } }` |
| `rider:location` | `order:<id>` | `{ orderId, latitude, longitude, at }` |
| `order:delivered` | `order:<id>` | the delivery event; the room is then emptied and its cached authorization dropped |

**`io.emit` is never used.** Every emission targets a room, and a test asserts
that the source file contains no global broadcast (NFR-05).
