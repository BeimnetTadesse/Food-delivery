# forkly — web client

React 19 + Vite single-page app serving all three roles: customer, restaurant
owner and rider.

Run it through Docker Compose from the repository root, not on its own — it
expects the API and the socket server on the same origin, behind the gateway:

```bash
docker compose up -d --build
```

Open http://localhost. `frontend/src` and `index.html` are bind-mounted, so
edits to them hot-reload with no rebuild. Everything else needs
`docker compose up -d --build frontend`.

## Layout

| Path | Holds |
| --- | --- |
| `src/pages/` | routed screens, grouped by area (`auth/`, `shop/`, `order/`) |
| `src/components/` | shared components, including the Leaflet maps and the role dashboards |
| `src/components/ui/` | shadcn/ui primitives — generated, avoid editing by hand |
| `src/api/` | one module per service, all calls go through the gateway |
| `src/redux/` | Redux Toolkit slices: `userSlice`, `ownerSlice` |
| `src/context/SocketContext.jsx` | the single Socket.IO connection |
| `src/assets/` | logo, category art, food photography |

## Two things to know

**The socket connects on sign-in, not on page load.** Socket.IO does not retry
after a server-side handshake rejection, so a socket opened while signed out
stays dead until a reload. `SocketContext` therefore uses `autoConnect: false`,
connects when a user id appears, disconnects on sign-out, and retries once on
`unauthorized`.

**Same origin, no CORS.** Every request goes to the gateway on the current
origin, and the auth token is an HttpOnly cookie the browser attaches by itself
— including on the WebSocket upgrade. There is no CORS configuration anywhere in
this project and there should not be.

## Styling

Tailwind v4 with shadcn/ui. The forkly palette is coral `#E8613C` on deep green
`#0E3B2E`; the landing page uses literal hex so restyling it cannot leak into
the signed-in app.
