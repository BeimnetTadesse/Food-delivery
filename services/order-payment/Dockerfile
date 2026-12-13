# Build from the REPO ROOT:  docker build -f services/order-payment/Dockerfile .
# The image mirrors the repo layout so that ../../shared resolves the same way
# inside the container as it does on a laptop.
FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json* ./
COPY services/order-payment/package.json services/order-payment/package.json
RUN npm install --omit=dev --workspaces --include-workspace-root

COPY shared ./shared
COPY services/order-payment ./services/order-payment

WORKDIR /app/services/order-payment
EXPOSE 4003
CMD ["node", "index.js"]
