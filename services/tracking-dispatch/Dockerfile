# Build from the REPO ROOT:  docker build -f services/tracking-dispatch/Dockerfile .
# The image mirrors the repo layout so that ../../shared resolves the same way
# inside the container as it does on a laptop.
FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json* ./
COPY services/tracking-dispatch/package.json services/tracking-dispatch/package.json
RUN npm install --omit=dev --workspaces --include-workspace-root

COPY shared ./shared
COPY services/tracking-dispatch ./services/tracking-dispatch

WORKDIR /app/services/tracking-dispatch
EXPOSE 4004
CMD ["node", "index.js"]
