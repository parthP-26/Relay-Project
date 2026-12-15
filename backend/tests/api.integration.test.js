import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAuthRouter } from '../src/routes/authRoutes.js';
import { createProjectRouter } from '../src/routes/projectRoutes.js';
import { createIngestRouter } from '../src/routes/ingestRoutes.js';
import { createEndpointRouter } from '../src/routes/endpointRoutes.js';
import { createSubscriptionRouter } from '../src/routes/subscriptionRoutes.js';
import { createDeliveryRouter } from '../src/routes/deliveryRoutes.js';
import { createAuthController } from '../src/controllers/authController.js';
import { createProjectController } from '../src/controllers/projectController.js';
import { createApiKeyController } from '../src/controllers/apiKeyController.js';
import { createEventController } from '../src/controllers/eventController.js';
import { createEndpointController } from '../src/controllers/endpointController.js';
import { createDeliveryController } from '../src/controllers/deliveryController.js';
import { createAuthService } from '../src/services/authService.js';
import { createProjectService } from '../src/services/projectService.js';
import { createApiKeyService } from '../src/services/apiKeyService.js';
import { createEventService } from '../src/services/eventService.js';
import { createEndpointService } from '../src/services/endpointService.js';
import { createDeliveryService } from '../src/services/deliveryService.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { createApiKeyMiddleware } from '../src/middleware/apiKeyAuth.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';
import { processDeliveryJob } from '../src/workers/deliveryWorker.js';
import { verifyWebhookSignature } from '../src/utils/crypto.js';

/**
 * Builds an in-memory relational store implementing the exact repository contracts
 * so the full Express HTTP stack, auth, RBAC/ownership, idempotency, delivery worker,
 * retries, and real HTTP webhook signing can be tested deterministically without external DB/Redis.
 */
function createInMemoryStore() {
  let seq = 1;
  const nextId = (prefix) => `${prefix}_${seq++}`;
  const db = {
    users: [],
    projects: [],
    apiKeys: [],
    events: [],
    endpoints: [],
    subscriptions: [],
    deliveries: [],
    attempts: [],
  };

  const userRepo = {
    async findByEmail(email) {
      return db.users.find((u) => u.email === email) || null;
    },
    async findById(id) {
      return db.users.find((u) => u.id === id) || null;
    },
    async findPublicById(id) {
      const u = db.users.find((x) => x.id === id);
      if (!u) return null;
      const { passwordHash: _ph, ...pub } = u;
      return pub;
    },
    async create({ email, name, passwordHash }) {
      const now = new Date();
      const user = { id: nextId('usr'), email, name, passwordHash, createdAt: now, updatedAt: now };
      db.users.push(user);
      const { passwordHash: _ph, ...pub } = user;
      return pub;
    },
    async updateProfile(id, { name }) {
      const u = db.users.find((x) => x.id === id);
      u.name = name;
      u.updatedAt = new Date();
      const { passwordHash: _ph, ...pub } = u;
      return pub;
    },
    async updatePassword(id, passwordHash) {
      const u = db.users.find((x) => x.id === id);
      u.passwordHash = passwordHash;
      return { id: u.id };
    },
  };

  const projectRepo = {
    async listByUser(userId) {
      return db.projects.filter((p) => p.userId === userId);
    },
    async findOwnedById(projectId, userId) {
      return db.projects.find((p) => p.id === projectId && p.userId === userId) || null;
    },
    async create({ userId, name, slug, description }) {
      const now = new Date();
      const project = { id: nextId('prj'), userId, name, slug, description, createdAt: now, updatedAt: now };
      db.projects.push(project);
      return project;
    },
    async updateOwned(projectId, data) {
      const p = db.projects.find((x) => x.id === projectId);
      Object.assign(p, data, { updatedAt: new Date() });
      return p;
    },
    async deleteOwned(projectId) {
      db.projects = db.projects.filter((x) => x.id !== projectId);
      return { id: projectId };
    },
  };

  const apiKeyRepo = {
    async listByProject(projectId) {
      return db.apiKeys
        .filter((k) => k.projectId === projectId)
        .map(({ keyHash: _kh, ...rest }) => rest);
    },
    async findByIdInProject(keyId, projectId) {
      return db.apiKeys.find((k) => k.id === keyId && k.projectId === projectId) || null;
    },
    async findActiveByHash(keyHash) {
      const key = db.apiKeys.find((k) => k.keyHash === keyHash);
      if (!key) return null;
      const project = db.projects.find((p) => p.id === key.projectId);
      return { ...key, project };
    },
    async create({ projectId, name, keyPrefix, keyHash }) {
      const now = new Date();
      const key = {
        id: nextId('key'),
        projectId,
        name,
        keyPrefix,
        keyHash,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      db.apiKeys.push(key);
      const { keyHash: _kh, ...pub } = key;
      return pub;
    },
    async revoke(keyId) {
      const k = db.apiKeys.find((x) => x.id === keyId);
      k.revokedAt = new Date();
      const { keyHash: _kh, ...pub } = k;
      return pub;
    },
    async regenerate({ oldKeyId, projectId, name, keyPrefix, keyHash }) {
      await this.revoke(oldKeyId);
      return this.create({ projectId, name, keyPrefix, keyHash });
    },
    async touchLastUsed(keyId) {
      const k = db.apiKeys.find((x) => x.id === keyId);
      if (k) k.lastUsedAt = new Date();
    },
  };

  const endpointRepo = {
    async listByProject(projectId) {
      return db.endpoints
        .filter((e) => e.projectId === projectId)
        .map(({ signingSecretEncrypted: _s, ...pub }) => ({
          ...pub,
          subscriptions: db.subscriptions.filter((s) => s.endpointId === pub.id),
        }));
    },
    async findByIdWithProject(endpointId) {
      const ep = db.endpoints.find((e) => e.id === endpointId);
      if (!ep) return null;
      return {
        ...ep,
        project: db.projects.find((p) => p.id === ep.projectId),
        subscriptions: db.subscriptions.filter((s) => s.endpointId === ep.id),
      };
    },
    async findPublicById(endpointId) {
      const ep = db.endpoints.find((e) => e.id === endpointId);
      if (!ep) return null;
      const { signingSecretEncrypted: _s, ...pub } = ep;
      return {
        ...pub,
        subscriptions: db.subscriptions.filter((s) => s.endpointId === ep.id),
        deliveries: db.deliveries.filter((d) => d.endpointId === ep.id),
      };
    },
    async createWithSubscriptions({
      projectId,
      url,
      description,
      signingSecretEncrypted,
      isActive,
      eventTypes = [],
    }) {
      const now = new Date();
      const ep = {
        id: nextId('ep'),
        projectId,
        url,
        description,
        signingSecretEncrypted,
        isActive,
        createdAt: now,
        updatedAt: now,
      };
      db.endpoints.push(ep);
      for (const eventType of [...new Set(eventTypes)]) {
        db.subscriptions.push({ id: nextId('sub'), endpointId: ep.id, eventType, createdAt: now });
      }
      return this.findPublicById(ep.id);
    },
    async update(endpointId, data) {
      const ep = db.endpoints.find((e) => e.id === endpointId);
      Object.assign(ep, data, { updatedAt: new Date() });
      return this.findPublicById(endpointId);
    },
    async delete(endpointId) {
      db.endpoints = db.endpoints.filter((e) => e.id !== endpointId);
    },
    async listSubscriptions(endpointId) {
      return db.subscriptions.filter((s) => s.endpointId === endpointId);
    },
    async createSubscription({ endpointId, eventType }) {
      const dup = db.subscriptions.find(
        (s) => s.endpointId === endpointId && s.eventType === eventType
      );
      if (dup) {
        const err = new Error('Unique violation');
        err.code = '23505';
        throw err;
      }
      const sub = { id: nextId('sub'), endpointId, eventType, createdAt: new Date() };
      db.subscriptions.push(sub);
      return sub;
    },
    async findSubscriptionWithProject(subscriptionId) {
      const sub = db.subscriptions.find((s) => s.id === subscriptionId);
      if (!sub) return null;
      const ep = await this.findByIdWithProject(sub.endpointId);
      return { ...sub, endpoint: ep };
    },
    async deleteSubscription(subscriptionId) {
      db.subscriptions = db.subscriptions.filter((s) => s.id !== subscriptionId);
    },
  };

  const eventRepo = {
    async findByIdempotencyKey(projectId, idempotencyKey) {
      return (
        db.events.find((e) => e.projectId === projectId && e.idempotencyKey === idempotencyKey) ||
        null
      );
    },
    async createWithDeliveries({
      projectId,
      eventType,
      payload,
      idempotencyKey,
      maxAttempts,
    }) {
      if (idempotencyKey) {
        const existing = await this.findByIdempotencyKey(projectId, idempotencyKey);
        if (existing) return { event: existing, deliveries: [], deduplicated: true };
      }
      const now = new Date();
      const event = {
        id: nextId('evt'),
        projectId,
        eventType,
        payload,
        idempotencyKey,
        createdAt: now,
      };
      db.events.push(event);

      const activeEndpoints = db.endpoints.filter(
        (ep) =>
          ep.projectId === projectId &&
          ep.isActive &&
          db.subscriptions.some(
            (s) => s.endpointId === ep.id && (s.eventType === eventType || s.eventType === '*')
          )
      );

      const deliveries = activeEndpoints.map((ep) => {
        const d = {
          id: nextId('del'),
          projectId,
          eventId: event.id,
          endpointId: ep.id,
          status: 'PENDING',
          attemptCount: 0,
          maxAttempts,
          nextRetryAt: null,
          lastStatusCode: null,
          lastError: null,
          lastAttemptAt: null,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        db.deliveries.push(d);
        return d;
      });

      return { event, deliveries, deduplicated: false };
    },
    async listByProject(projectId, { page = 1, limit = 20 } = {}) {
      const items = db.events.filter((e) => e.projectId === projectId);
      return {
        items,
        pagination: { page, limit, total: items.length, totalPages: 1 },
      };
    },
    async findByIdInProject(eventId, projectId) {
      const ev = db.events.find((e) => e.id === eventId && e.projectId === projectId);
      if (!ev) return null;
      return {
        ...ev,
        deliveries: db.deliveries.filter((d) => d.eventId === ev.id),
      };
    },
  };

  const deliveryRepo = {
    async createSingle({ projectId, eventId, endpointId, maxAttempts }) {
      const now = new Date();
      const d = {
        id: nextId('del'),
        projectId,
        eventId,
        endpointId,
        status: 'PENDING',
        attemptCount: 0,
        maxAttempts,
        nextRetryAt: null,
        lastStatusCode: null,
        lastError: null,
        lastAttemptAt: null,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      db.deliveries.push(d);
      return d;
    },
    async findByIdWithDetails(deliveryId) {
      const d = db.deliveries.find((x) => x.id === deliveryId);
      if (!d) return null;
      return {
        ...d,
        project: db.projects.find((p) => p.id === d.projectId),
        event: db.events.find((e) => e.id === d.eventId),
        endpoint: db.endpoints.find((ep) => ep.id === d.endpointId),
        attempts: db.attempts.filter((a) => a.deliveryId === d.id),
      };
    },
    async findByIdForWorker(deliveryId) {
      return this.findByIdWithDetails(deliveryId);
    },
    async listByProject(projectId, { status, page = 1, limit = 20 } = {}) {
      const items = db.deliveries
        .filter((d) => d.projectId === projectId && (!status || d.status === status))
        .map((d) => ({
          ...d,
          event: db.events.find((e) => e.id === d.eventId),
          endpoint: db.endpoints.find((ep) => ep.id === d.endpointId),
        }));
      return {
        items,
        pagination: { page, limit, total: items.length, totalPages: 1 },
      };
    },
    async markProcessing(deliveryId) {
      const d = db.deliveries.find((x) => x.id === deliveryId);
      d.status = 'PROCESSING';
      return d;
    },
    async recordAttemptAndUpdate(data) {
      const attempt = {
        id: nextId('att'),
        ...data,
        createdAt: new Date(),
      };
      db.attempts.push(attempt);
      const d = db.deliveries.find((x) => x.id === data.deliveryId);
      d.status = data.nextStatus;
      d.attemptCount = data.attemptNumber;
      d.lastStatusCode = data.responseStatusCode;
      d.lastError = data.errorMessage;
      d.nextRetryAt = data.nextRetryAt;
      d.lastAttemptAt = new Date();
      d.completedAt = data.completedAt;
      d.updatedAt = new Date();
      return { attempt, delivery: d };
    },
    async resetForManualRetry(deliveryId) {
      const d = db.deliveries.find((x) => x.id === deliveryId);
      d.status = 'PENDING';
      d.nextRetryAt = null;
      d.lastError = null;
      d.completedAt = null;
      return d;
    },
    async getProjectAnalytics(projectId) {
      const events = db.events.filter((e) => e.projectId === projectId);
      const deliveries = db.deliveries.filter((d) => d.projectId === projectId);
      const succeeded = deliveries.filter((d) => d.status === 'SUCCEEDED').length;
      const failed = deliveries.filter(
        (d) => d.status === 'FAILED' || d.status === 'PERMANENTLY_FAILED'
      ).length;
      return {
        summary: {
          totalEvents: events.length,
          totalDeliveries: deliveries.length,
          successfulDeliveries: succeeded,
          failedDeliveries: failed,
          pendingDeliveries: deliveries.filter((d) => d.status === 'PENDING').length,
          successRate: succeeded + failed > 0 ? Math.round((succeeded / (succeeded + failed)) * 100) : 0,
          avgResponseTimeMs: 10,
        },
        volumeOverTime: [],
        topEventTypes: [],
        endpointPerformance: [],
        recentFailedDeliveries: [],
      };
    },
  };

  return {
    db,
    userRepo,
    projectRepo,
    apiKeyRepo,
    endpointRepo,
    eventRepo,
    deliveryRepo,
  };
}

describe('Relay Backend API & End-to-End Flow', () => {
  let app;
  let queuedJobs;
  let store;
  let webhookReceiver;
  let receiverPort;
  let receivedWebhooks;
  let receiverMode = 'ok';

  beforeAll(async () => {
    receivedWebhooks = [];
    webhookReceiver = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        receivedWebhooks.push({ headers: req.headers, rawBody });
        if (receiverMode === 'fail500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'simulated downstream error' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ received: true }));
      });
    });

    await new Promise((resolve) => {
      webhookReceiver.listen(0, '127.0.0.1', () => {
        receiverPort = webhookReceiver.address().port;
        resolve();
      });
    });

    store = createInMemoryStore();
    queuedJobs = [];
    const enqueueJob = async (job) => queuedJobs.push(job);
    const allowPublicOrTestLookup = async (url) => ({
      normalizedUrl: url,
      resolvedAddresses: [{ address: '127.0.0.1', family: 4 }],
    });

    const authSvc = createAuthService({ users: store.userRepo });
    const projectSvc = createProjectService({ projects: store.projectRepo });
    const apiKeySvc = createApiKeyService({
      apiKeys: store.apiKeyRepo,
      projects: projectSvc,
    });
    const eventSvc = createEventService({
      events: store.eventRepo,
      projects: projectSvc,
      enqueueJob,
    });
    const endpointSvc = createEndpointService({
      endpoints: store.endpointRepo,
      events: store.eventRepo,
      deliveries: store.deliveryRepo,
      projects: projectSvc,
      validateUrl: async (url) => {
        // Still reject real SSRF domains unless targeting our test receiver port
        if (url.includes(`127.0.0.1:${receiverPort}`)) {
          return allowPublicOrTestLookup(url);
        }
        const { validateWebhookUrl } = await import('../src/utils/ssrf.js');
        return validateWebhookUrl(url, {
          allowHttp: true,
          lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        });
      },
      enqueueJob,
    });
    const deliverySvc = createDeliveryService({
      deliveries: store.deliveryRepo,
      projects: projectSvc,
      enqueueJob,
      getCache: () => null,
    });

    const requireAuth = createAuthMiddleware({ users: store.userRepo });
    const requireApiKey = createApiKeyMiddleware({ apiKeys: store.apiKeyRepo });

    app = createApp({
      authRouter: createAuthRouter({
        controller: createAuthController({ service: authSvc }),
        requireAuth,
      }),
      projectRouter: createProjectRouter({
        projects: createProjectController({ service: projectSvc }),
        apiKeys: createApiKeyController({ service: apiKeySvc }),
        events: createEventController({ service: eventSvc }),
        endpoints: createEndpointController({ service: endpointSvc }),
        deliveries: createDeliveryController({ service: deliverySvc }),
        requireAuth,
      }),
      ingestRouter: createIngestRouter({
        controller: createEventController({ service: eventSvc }),
        requireApiKey,
      }),
      endpointRouter: createEndpointRouter({
        controller: createEndpointController({ service: endpointSvc }),
        requireAuth,
      }),
      subscriptionRouter: createSubscriptionRouter({
        controller: createEndpointController({ service: endpointSvc }),
        requireAuth,
      }),
      deliveryRouter: createDeliveryRouter({
        controller: createDeliveryController({ service: deliverySvc }),
        requireAuth,
      }),
      healthCheckFn: async () => ({
        ok: true,
        dependencies: { postgres: 'up', redis: 'up' },
      }),
    });
  });

  afterAll(async () => {
    await new Promise((resolve) => webhookReceiver.close(resolve));
  });

  it('registers users, prevents cross-user IDOR, enforces API keys, ingests events with idempotency, delivers signed webhooks, handles failure + manual retry, and reports analytics', async () => {
    // 1. Register User A & User B
    const regA = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Alice', email: 'alice@example.com', password: 'Password123!' });
    expect(regA.status).toBe(201);
    expect(regA.body.data.user.passwordHash).toBeUndefined();
    const tokenA = regA.body.data.token;

    const regB = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Bob', email: 'bob@example.com', password: 'Password123!' });
    expect(regB.status).toBe(201);
    const tokenB = regB.body.data.token;

    // 2. Create project as Alice
    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Payments Core', description: 'Billing events' });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data.project.id;

    // 3. Bob MUST NOT be able to access Alice's project
    const idorRes = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(idorRes.status).toBe(404);

    // 4. Generate API key
    const keyRes = await request(app)
      .post(`/api/projects/${projectId}/keys`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Backend Service' });
    expect(keyRes.status).toBe(201);
    const plaintextKey = keyRes.body.data.plaintextKey;
    const keyId = keyRes.body.data.apiKey.id;
    expect(plaintextKey.startsWith('relay_live_')).toBe(true);

    // 5. Reject SSRF endpoint registration
    const ssrfRes = await request(app)
      .post(`/api/projects/${projectId}/endpoints`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ url: 'http://169.254.169.254/latest/meta-data' });
    expect(ssrfRes.status).toBe(400);

    // 6. Register valid test receiver endpoint + subscribe to order.created
    const epRes = await request(app)
      .post(`/api/projects/${projectId}/endpoints`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        url: `http://127.0.0.1:${receiverPort}/webhooks`,
        description: 'Local test receiver',
        eventTypes: ['order.created'],
      });
    expect(epRes.status).toBe(201);
    const signingSecret = epRes.body.data.signingSecret;

    // 7. Ingest event with Idempotency-Key
    const ingest1 = await request(app)
      .post('/api/v1/events')
      .set('X-API-Key', plaintextKey)
      .set('Idempotency-Key', 'idem-order-501')
      .send({
        eventType: 'order.created',
        data: { orderId: 'ORD_501', amount: 5000, currency: 'INR' },
      });
    expect(ingest1.status).toBe(202);
    expect(ingest1.body.deliveriesScheduled).toBe(1);
    expect(queuedJobs).toHaveLength(1);

    // Replay same Idempotency-Key -> deduplicated, no extra delivery job
    const ingestDup = await request(app)
      .post('/api/v1/events')
      .set('X-API-Key', plaintextKey)
      .set('Idempotency-Key', 'idem-order-501')
      .send({
        eventType: 'order.created',
        data: { orderId: 'ORD_501', amount: 5000, currency: 'INR' },
      });
    expect(ingestDup.status).toBe(200);
    expect(ingestDup.body.deduplicated).toBe(true);
    expect(ingestDup.body.eventId).toBe(ingest1.body.eventId);
    expect(queuedJobs).toHaveLength(1);

    // 8. Execute worker delivery against real local HTTP receiver and verify HMAC signature!
    const deliveryId1 = queuedJobs[0].deliveryId;
    const workerRes = await processDeliveryJob(deliveryId1, {
      deliveries: store.deliveryRepo,
      validateUrl: async (url) => ({
        normalizedUrl: url,
        resolvedAddresses: [{ address: '127.0.0.1', family: 4 }],
      }),
      enqueueJob: async (j) => queuedJobs.push(j),
    });
    expect(workerRes.status).toBe('SUCCEEDED');
    expect(receivedWebhooks).toHaveLength(1);

    const delivered = receivedWebhooks[0];
    expect(
      verifyWebhookSignature({
        secret: signingSecret,
        timestamp: delivered.headers['x-relay-timestamp'],
        rawBody: delivered.rawBody,
        signatureHeader: delivered.headers['x-relay-signature'],
      })
    ).toBe(true);

    // 9. Simulate 500 failure, verify retry scheduling + manual retry recovery
    receiverMode = 'fail500';
    const ingest2 = await request(app)
      .post('/api/v1/events')
      .set('X-API-Key', plaintextKey)
      .send({
        eventType: 'order.created',
        data: { orderId: 'ORD_502', amount: 1200 },
      });
    expect(ingest2.status).toBe(202);
    const deliveryId2 = queuedJobs[queuedJobs.length - 1].deliveryId;

    const failResult = await processDeliveryJob(deliveryId2, {
      deliveries: store.deliveryRepo,
      validateUrl: async (url) => ({
        normalizedUrl: url,
        resolvedAddresses: [{ address: '127.0.0.1', family: 4 }],
      }),
      enqueueJob: async (j) => queuedJobs.push(j),
    });
    expect(failResult.status).toBe('FAILED');
    expect(failResult.shouldRetry).toBe(true);

    // Manual retry after downstream recovers
    receiverMode = 'ok';
    const retryApiRes = await request(app)
      .post(`/api/deliveries/${deliveryId2}/retry`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(retryApiRes.status).toBe(202);

    const recoveryRes = await processDeliveryJob(deliveryId2, {
      deliveries: store.deliveryRepo,
      validateUrl: async (url) => ({
        normalizedUrl: url,
        resolvedAddresses: [{ address: '127.0.0.1', family: 4 }],
      }),
      enqueueJob: async (j) => queuedJobs.push(j),
    });
    expect(recoveryRes.status).toBe('SUCCEEDED');

    // Test endpoint & subscription management
    const testPing = await request(app)
      .post(`/api/endpoints/${epRes.body.data.endpoint.id}/test`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(testPing.status).toBe(202);

    const subAdd = await request(app)
      .post(`/api/endpoints/${epRes.body.data.endpoint.id}/subscriptions`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ eventType: 'payment.succeeded' });
    expect(subAdd.status).toBe(201);

    const subDel = await request(app)
      .delete(`/api/subscriptions/${subAdd.body.data.subscription.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(subDel.status).toBe(200);

    // 10. Verify Delivery logs & Analytics reflect real stored data
    const delList = await request(app)
      .get(`/api/projects/${projectId}/deliveries`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delList.status).toBe(200);
    expect(delList.body.data.items.length).toBeGreaterThanOrEqual(2);

    const delDetail = await request(app)
      .get(`/api/deliveries/${deliveryId2}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delDetail.status).toBe(200);
    expect(delDetail.body.data.delivery.attempts.length).toBe(2);

    const analyticsRes = await request(app)
      .get(`/api/projects/${projectId}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.analytics.summary.totalEvents).toBe(3);
    expect(analyticsRes.body.data.analytics.summary.successfulDeliveries).toBe(2);

    // 11. Regenerate & Revoke API key and confirm immediate rejection
    const regenRes = await request(app)
      .post(`/api/projects/${projectId}/keys/${keyId}/regenerate`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(regenRes.status).toBe(201);
    const newKey = regenRes.body.data.plaintextKey;
    const newKeyId = regenRes.body.data.apiKey.id;

    // Old key was revoked on regenerate
    const oldRejected = await request(app)
      .post('/api/v1/events')
      .set('X-API-Key', plaintextKey)
      .send({ eventType: 'order.created', data: { test: true } });
    expect(oldRejected.status).toBe(401);

    const revokeRes = await request(app)
      .delete(`/api/projects/${projectId}/keys/${newKeyId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(revokeRes.status).toBe(200);

    const rejectedIngest = await request(app)
      .post('/api/v1/events')
      .set('X-API-Key', newKey)
      .send({ eventType: 'order.created', data: { test: true } });
    expect(rejectedIngest.status).toBe(401);

    // Profile & Password change
    const profRes = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Alice Updated' });
    expect(profRes.status).toBe(200);
    expect(profRes.body.data.user.name).toBe('Alice Updated');

    const pwRes = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ currentPassword: 'Password123!', newPassword: 'NewPassword456!' });
    expect(pwRes.status).toBe(200);

    // 12. Health & Swagger JSON
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    const docsRes = await request(app).get('/api/docs.json');
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.openapi).toBe('3.0.3');
  });

  it('enforces rate limits with HTTP 429', async () => {
    const express = (await import('express')).default;
    const limitedApp = express();
    const strictLimiter = createRateLimiter({
      windowMs: 60000,
      max: 2,
      prefix: 'test-strict',
      keyGenerator: () => 'fixed-test-key',
      skip: () => false,
    });
    limitedApp.get('/limited', strictLimiter, (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const r1 = await request(limitedApp).get('/limited');
    const r2 = await request(limitedApp).get('/limited');
    const r3 = await request(limitedApp).get('/limited');
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
