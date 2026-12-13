# Architecture decision records

Six records in MADR format, under ISO/IEC/IEEE 42010:2022. Proposal Objective 1
commits to at least four.

| ADR | Decision | Status |
| --- | --- | --- |
| [001](ADR-001-decomposition.md) | Four services by business capability, logical database per service | accepted |
| [002](ADR-002-gateway.md) | Nginx single entry point, round-robin, no session affinity | accepted |
| [003](ADR-003-redis.md) | One Redis instance for cache, geospatial index, pub/sub and rate limiting | accepted |
| [004](ADR-004-socket-rooms.md) | Authenticated handshake and per-order room isolation | accepted |
| [005](ADR-005-osrm.md) | Self-hosted OSRM on a regional extract, server-side, Haversine fallback | accepted |
| [006](ADR-006-adapters.md) | External providers behind adapters with local simulated modes | accepted |

## Departures from the proposal recorded here

Two decisions differ from what the proposal said, deliberately. Both are argued
in their record and must be named in the final report rather than left to be
discovered:

- **ADR-002** rejects the `ip_hash` session affinity that risk R3's mitigation
  prescribed, in favour of the Socket.IO Redis adapter, which removes the need
  for affinity instead of working around it.
- **ADR-006** defaults payment to a local mock rather than the "official
  sandbox modes" named in proposal §4.2. The Razorpay test path exists and is
  one environment variable away.
