# C4 diagrams

Three levels, as required by proposal Objective 1 and §5.2. PlantUML source
plus rendered PNG; regenerate with:

```bash
java -jar plantuml.jar -tpng docs/c4/*.puml
```

| Level | File | Shows |
| --- | --- | --- |
| 1 Context | `context.puml` → `c4-context.png` | The platform as one box, its three human roles, and the four external systems it depends on |
| 2 Container | `container.puml` → `c4-container.png` | The SPA, the gateway, the four services with their ports and replica counts, MongoDB's four logical databases, Redis, and every call between them |
| 3 Component | `component.puml` → `c4-component.png` | Inside Tracking and Dispatch — socket gateway, room authorization, room manager, dispatch scorer, geospatial client, routing client, event handlers, rider API, assignment repository |

Level 3 covers the Tracking and Dispatch service because it is the only one
with internal structure worth decomposing; the other three are a routes →
controller → model chain.

## A note on styling

These use hand-rolled C4 conventions (`_style.iuml`) rather than the
C4-PlantUML library, so they render with no network access and no external
include. The notation is unchanged: person, system, container, component and
external, each with its technology and a one-line responsibility.
