FROM node:22-alpine AS base

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY db ./db

RUN addgroup -S relay && adduser -S relay -G relay
USER relay

EXPOSE 4000

CMD ["node", "src/server.js"]
