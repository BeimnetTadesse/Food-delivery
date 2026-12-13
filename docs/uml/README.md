# UML 2.5 diagrams

Seven diagrams covering the four views named in proposal §5.2. PlantUML source
plus rendered PNG; regenerate with:

```bash
java -jar plantuml.jar -tpng docs/uml/*.puml
```

| Diagram | File | Shows |
| --- | --- | --- |
| Use Case | `usecase.puml` | All three actors, 20 use cases, and the four cross-cutting ones (`<<include>>`): handshake authentication, order authorization, scored dispatch, route computation |
| Class / Domain | `class.puml` | One package per service. Every cross-boundary reference is a plain identifier, never an association — the diagram makes NFR-10 visible |
| Sequence 1 | `seq-1-place-order.puml` | Multi-restaurant checkout and payment, including the single batched shop lookup and the `order.placed` event |
| Sequence 2 | `seq-2-dispatch.puml` | Scored dispatch: radius search, load filter, OSRM matrix, the score arithmetic, waves, and the atomic claim when two riders tap together |
| Sequence 3 | `seq-3-gps-streaming.puml` | Handshake authentication, room authorization granted and refused side by side, throttled checkpointing, and cross-replica fan-out |
| Sequence 4 | `seq-4-otp-handoff.puml` | OTP issue and verification, then the room teardown that ends location access |
| Deployment | `deployment.puml` | The Compose topology: containers, replica counts, ports, the single published port, the volume, and the bind mounts |

## Which to present

Sequence 3 is the one to walk the panel through. It is the only diagram that
shows the acceptance criterion being enforced rather than merely stated: the
same `subscribe:order` call succeeds for the order's customer and is refused
for an unrelated one, in adjacent interactions.
