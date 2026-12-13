# Service API contracts

Four OpenAPI 3.0 documents, one per service, frozen as the inter-service
baseline (risk R2). Any change needs the Lead Architect's agreement before
either side implements it.

| File | Service | Port | Public prefix |
| --- | --- | --- | --- |
| `user-auth.yaml` | User and Authentication | 4001 | `/api/auth`, `/api/user` |
| `restaurant-menu.yaml` | Restaurant and Menu | 4002 | `/api/shop`, `/api/item` |
| `order-payment.yaml` | Order and Payment | 4003 | `/api/order` |
| `tracking-dispatch.yaml` | Tracking and Dispatch | 4004 | `/api/track`, `/socket.io` |
| `events.md` | Redis pub/sub channels and Socket.IO events | — | — |

## Conventions that apply to all four

**Authentication.** A JWT in an HttpOnly cookie named `token`, carrying
`{ userId, role }`. A `Authorization: Bearer <token>` header is accepted as an
alternative, used by test scripts. Missing or invalid → `401`. Valid but the
wrong role → `403`.

**Internal endpoints.** Paths under `/internal` are service-to-service only.
They require the header `x-internal-key`, are not routed by the gateway, and
are not openable with an end-user token. They appear in these documents because
they are part of the contract between services.

**Errors.** Every error response is `{ "message": "<human readable>" }`.

| Status | Meaning |
| --- | --- |
| 400 | validation failed, or the request is invalid in this state |
| 401 | no token, or the token is invalid or expired |
| 403 | authenticated but not permitted, or a bad internal key |
| 404 | the named resource does not exist |
| 409 | the resource changed under you (a delivery offer already taken) |
| 429 | per-user rate limit exceeded |
| 500 | unhandled server error |
