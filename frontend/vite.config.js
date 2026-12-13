import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: true,
    port: 5173,
    // The gateway proxies to this container by its service name. Nginx is
    // configured to forward the original Host, but allow the internal name
    // too so a header mistake degrades to a warning instead of a blank page.
    allowedHosts: ["localhost", "frontend"],
    // In development the SPA runs on 5173 but the API lives behind the gateway.
    // Proxying keeps every request same-origin, exactly as in production, so
    // cookies and the WebSocket upgrade behave identically in both.
    proxy: {
      "/api": { target: process.env.GATEWAY_URL || "http://localhost", changeOrigin: true },
      "/public": { target: process.env.GATEWAY_URL || "http://localhost", changeOrigin: true },
      "/socket.io": { target: process.env.GATEWAY_URL || "http://localhost", ws: true, changeOrigin: true },
    },
  },
})
