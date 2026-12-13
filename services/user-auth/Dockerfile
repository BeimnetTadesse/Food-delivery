# Build from the REPO ROOT:  docker build -f services/user-auth/Dockerfile .
# The image mirrors the repo layout so that ../../shared resolves the same way
# inside the container as it does on a laptop.
FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json* ./
COPY services/user-auth/package.json services/user-auth/package.json
RUN npm install --omit=dev --workspaces --include-workspace-root

COPY shared ./shared
COPY services/user-auth ./services/user-auth

WORKDIR /app/services/user-auth
EXPOSE 4001
CMD ["node", "index.js"]
