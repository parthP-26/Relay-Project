# Relay — Architecture & Engineering Specification (Phases 1 & 2)

**Tagline:** Reliable event delivery, without the complexity.

---

## 1. System Architecture

```mermaid
flowchart LR
    Client["Developer Application"] -->|"POST /api/v1/events + X-API-Key"| API["Relay API (Node.js + Express)"]
    User["Developer Console (React + Vite)"] -->|"REST + JWT"| API

    API -->|"Parameterized SQL Tx (pg)"| PG[("PostgreSQL 16 + pgvector (Dbmate)")]
    API -->|"Rate Limits + Analytics Cache"| Redis[("Redis 7")]
    API -->|"Enqueue Delivery Jobs"| BullMQ["BullMQ Queue"]

    BullMQ -->|"Consume & Execute"| Worker["Webhook Delivery Worker"]
    Worker -->|"Signed HTTP POST (SSRF-Checked + HMAC-SHA256)"| Ext["External Webhook Endpoint"]
    Worker -->|"Record Attempt + Schedule Retry"| PG
    Worker -->|"Delayed Retry (1m, 5m, 15m, 30m, 1h)"| BullMQ

    API -->|"Project-Scoped RAG (POST /ai/ask)"| AI["Relay AI Layer (Configurable LLM + Embeddings)"]
    AI -->|"Cosine Search (<=>) Scoped to project_id"| PG
```

### Architectural Guarantees
- **Persistence:** PostgreSQL 16 accessed via `pg` (`node-postgres`) connection pooling and explicit SQL transactions (`BEGIN` / `COMMIT` / `ROLLBACK`), managed with **Dbmate** migrations (`backend/db/migrations/`).
- **Delivery Semantics:** At-least-once delivery with `Idempotency-Key` ingestion deduplication and worker-level `SUCCEEDED` idempotency guards.
- **Separation of Concerns:** `routes -> validators -> controllers -> services -> repositories -> pg`.

---

## 2. Database Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Project : owns
    Project ||--o{ ApiKey : has
    Project ||--o{ Event : receives
    Project ||--o{ WebhookEndpoint : configures
    Project ||--o{ Delivery : tracks
    Project ||--o{ IdempotencyRecord : enforces

    WebhookEndpoint ||--o{ EventSubscription : subscribes
    WebhookEndpoint ||--o{ Delivery : receives
    Event ||--o{ Delivery : triggers
    Delivery ||--o{ DeliveryAttempt : logs
```

---

## 3. API Specification Summary

- **System & Docs:** `GET /api/health`, `GET /api/docs`, `GET /api/docs.json`
- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/me`, `PATCH /api/auth/password`, `POST /api/auth/logout`
- **Projects:** `GET/POST /api/projects`, `GET/PATCH/DELETE /api/projects/:projectId`
- **API Keys:** `GET/POST /api/projects/:projectId/keys`, `POST /api/projects/:projectId/keys/:keyId/regenerate`, `DELETE /api/projects/:projectId/keys/:keyId`
- **Events:** `POST /api/v1/events` (API key auth), `GET /api/projects/:projectId/events`, `GET /api/projects/:projectId/events/:eventId`
- **Endpoints & Subscriptions:** `GET/POST /api/projects/:projectId/endpoints`, `GET/PATCH/DELETE /api/endpoints/:endpointId`, `POST /api/endpoints/:endpointId/test`, `GET/POST /api/endpoints/:endpointId/subscriptions`, `DELETE /api/subscriptions/:subscriptionId`
- **Deliveries & Analytics:** `GET /api/projects/:projectId/deliveries`, `GET /api/deliveries/:deliveryId`, `POST /api/deliveries/:deliveryId/retry`, `GET /api/projects/:projectId/analytics`
- **Relay AI (Phase 2):** `POST /api/projects/:projectId/ai/ask`, `POST /api/projects/:projectId/ai/sync`

---

## 4. Frontend Views (9 Views)

1. `LoginPage` (`/login`)
2. `RegisterPage` (`/register`)
3. `ProjectsPage` (`/projects`) — Workspace metrics, project list, inline project creation
4. `ProjectOverviewPage` (`/projects/:projectId`) — KPI cards, Recharts analytics, endpoint performance, recent failures
5. `ApiKeysPage` (`/projects/:projectId/keys`) — Key generation, one-time reveal, regenerate, revoke
6. `EndpointsPage` (`/projects/:projectId/endpoints`) — Register/edit endpoints, one-time HMAC secret reveal, test ping, inline event subscriptions
7. `DeliveriesPage` (`/projects/:projectId/deliveries`) — Events & Delivery Logs tabs, Send Event tester, filters, Delivery & Attempt Inspector, manual retry
8. `AiAssistantPage` (`/projects/:projectId/ai`) — Project-scoped Relay AI assistant with citations & log syncing
9. `SettingsPage` (`/settings`) — Profile update, password change, theme toggle, logout

---

## 5. Security Controls (OWASP Reference)

- **Broken Access Control:** Ownership checks (`project.userId === req.user.id`) on every project, key, endpoint, subscription, delivery, analytics, and AI query.
- **SQL Injection Prevention:** Every query in `backend/src/repositories/` and `backend/src/ai/` uses `pg` positional parameters (`$1, $2, ...`) — never string interpolation of user inputs.
- **AI Security & Prompt-Injection Defense:** Project ownership verified before retrieval; SQL `WHERE` clause and post-retrieval filter enforce strict `project_id` isolation; API keys/signing secrets/JWTs scrubbed before indexing and output; untrusted webhook payloads isolated inside `<untrusted_log_data>` fences; read-only assistant with explicit insufficient-evidence handling.
- **SSRF & DNS Rebinding:** Blocks private/loopback/CGNAT/link-local/metadata IPv4 & IPv6 CIDRs, validates DNS lookups before connecting, disables HTTP redirects, and pins validated IPs on outbound sockets.
- **Cryptography:** `bcrypt` (cost 12) passwords, `SHA-256` hashed API keys, `AES-256-GCM` encrypted webhook signing secrets, `HMAC-SHA256` signed payloads verified via `crypto.timingSafeEqual` with a 5-minute replay window.
- **Abuse & Leakage:** Redis-backed rate limiters (`login`, `ingest`, `retry`, `api`), `256kb` payload cap, `pino` header/secret redaction, and safe error envelopes.
