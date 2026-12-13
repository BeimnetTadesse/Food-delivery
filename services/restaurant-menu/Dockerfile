# Build from the REPO ROOT:  docker build -f services/restaurant-menu/Dockerfile .
# The image mirrors the repo layout so that ../../shared resolves the same way
# inside the container as it does on a laptop.
FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json* ./
COPY services/restaurant-menu/package.json services/restaurant-menu/package.json
RUN npm install --omit=dev --workspaces --include-workspace-root

COPY shared ./shared
COPY services/restaurant-menu ./services/restaurant-menu

WORKDIR /app/services/restaurant-menu
EXPOSE 4002
CMD ["node", "index.js"]
