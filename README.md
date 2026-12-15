# Relay — Event & Webhook Delivery Platform

> **Reliable event delivery, without the complexity.**

Relay is a developer-focused event ingestion and reliable webhook delivery platform built with Node.js, Express, PostgreSQL (`pg` + parameterized raw SQL), Dbmate migrations, Redis, BullMQ, and React.

## Documentation

- Architecture, ERD, API Summary & Security Controls: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Render Cloud Deployment Guide: [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)
- Postman Collection: [docs/postman_collection.json](./docs/postman_collection.json)
- Interactive Swagger / OpenAPI UI (when backend is running): `http://localhost:4000/api/docs`

---

## Runtime Requirements

- **Node.js:** `>=20.18.0` (verified on `v24.14.0`)
- **npm:** `>=10.0.0` (verified on `11.9.0`)
- **PostgreSQL:** `16` with `pgvector` extension (`pgvector/pgvector:pg16`)
- **Redis:** `7`
- **Dbmate:** `v2+` (included automatically in `docker-compose.yml`)
- **Docker & Docker Compose** (optional, for containerized infrastructure)

---

## Quick Start with Docker Compose

1. Copy `.env.example` to `.env` and update `JWT_SECRET` and `ENCRYPTION_KEY` for non-local environments:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL, Redis, Dbmate migrations, Backend API, BullMQ Worker, and Frontend:
   ```bash
   docker compose up --build
   ```
3. Open:
   - **Frontend Console:** `http://localhost:5173`
   - **Backend API:** `http://localhost:4000`
   - **Swagger Docs:** `http://localhost:4000/api/docs`
   - **Health Check:** `http://localhost:4000/api/health`

---

## Local Development

1. Ensure PostgreSQL 16, Redis 7, and Dbmate are available and configured in `.env`.
2. Install dependencies:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
3. Apply Dbmate SQL migrations and optionally seed development sample data:
   ```bash
   npm --prefix backend run db:migrate
   npm --prefix backend run db:seed
   ```
4. Start the API, delivery worker, and frontend:
   ```bash
   npm --prefix backend run dev
   npm --prefix backend run worker:dev
   npm --prefix frontend run dev
   ```

---

## Automated Tests & Lint

```bash
# Backend unit & integration tests (Vitest + Supertest)
npm --prefix backend test

# Backend ESLint check
npx --prefix backend eslint -c backend/eslint.config.js backend/src backend/tests backend/db

# Frontend tests (Vitest + Testing Library)
npm --prefix frontend test

# Frontend production build
npm --prefix frontend run build
```

---

## Webhook Signature Verification

Relay signs every outbound HTTP POST payload using HMAC-SHA256 over `${timestamp}.${rawBody}` and sends:
- `X-Relay-Event-Id`
- `X-Relay-Event-Type`
- `X-Relay-Timestamp` (Unix seconds)
- `X-Relay-Signature` (`v1=<hex_digest>`)

Verify signatures with `crypto.timingSafeEqual` and reject timestamps older than 5 minutes. Reference implementation: [`verifyWebhookSignature`](./backend/src/utils/crypto.js).
