FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .
EXPOSE 5173
# Dev server, so the demo can be edited live in front of the panel.
# For a production image, run `npm run build` and serve dist/ from Nginx.
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
