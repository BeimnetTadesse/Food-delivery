# Documentation

Everything the proposal and PMP commit to, apart from the final report and the
measurement results.

| Folder | Contents | Promised in |
| --- | --- | --- |
| `srs/` | 20 functional and 16 non-functional requirements under ISO/IEC/IEEE 29148:2018, with traceability to objectives, acceptance criteria and tests | Objective 1 (">= 15 requirements") |
| `api/` | Four OpenAPI 3.0 contracts (42 endpoints) plus the Redis and Socket.IO event contract | Objective 1, risk R2 |
| `adr/` | Six MADR records under ISO/IEC/IEEE 42010:2022 | Objective 1 (">= 4 ADRs") |
| `c4/` | Context, Container and Component, source and PNG | Objective 1, Objective 5 |
| `uml/` | Use Case, Class, four Sequence, Deployment, source and PNG | Objective 1, Objective 5, §5.2 |

## Reading order for a reviewer

1. `srs/SRS.md` §1 for scope and actors
2. `c4/c4-context.png`, then `c4-container.png`
3. `adr/README.md` and the six records — these carry the reasoning
4. `uml/seq-3-gps-streaming.png` for the security property
5. `api/` for the contracts

## Deviations from the proposal, recorded deliberately

Three, each argued where it belongs rather than left to be found:

| Deviation | Where it is argued |
| --- | --- |
| No `ip_hash` session affinity; the Redis adapter removes the need | ADR-002 |
| Payment defaults to a local mock rather than a live sandbox | ADR-006 |
| The feature layer began from an existing open-source codebase rather than greenfield | project README, "Baseline and attribution" — **raise with the supervisor as a change request under PMP §3.6** |

## Still outstanding

- k6 benchmark results, single instance versus two replicas (NFR-01…03)
- The live-stack run of `tests/security/order-isolation.js`
- The final architecture report and the presentation deck
