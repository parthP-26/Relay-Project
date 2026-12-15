import { Router } from 'express';
import { projectController as defaultProjectController } from '../controllers/projectController.js';
import { apiKeyController as defaultApiKeyController } from '../controllers/apiKeyController.js';
import { eventController as defaultEventController } from '../controllers/eventController.js';
import { endpointController as defaultEndpointController } from '../controllers/endpointController.js';
import { deliveryController as defaultDeliveryController } from '../controllers/deliveryController.js';
import { aiController as defaultAiController } from '../controllers/aiController.js';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  createProjectSchema,
  updateProjectSchema,
} from '../validators/projectValidator.js';
import { createApiKeySchema } from '../validators/apiKeyValidator.js';
import { listEventsQuerySchema } from '../validators/eventValidator.js';
import { createEndpointSchema } from '../validators/endpointValidator.js';
import {
  analyticsQuerySchema,
  listDeliveriesQuerySchema,
} from '../validators/deliveryValidator.js';
import { askAiSchema } from '../validators/aiValidator.js';

export function createProjectRouter({
  projects = defaultProjectController,
  apiKeys = defaultApiKeyController,
  events = defaultEventController,
  endpoints = defaultEndpointController,
  deliveries = defaultDeliveryController,
  ai = defaultAiController,
  requireAuth = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.use(requireAuth);

  // Project CRUD
  router.get('/', projects.list);
  router.post('/', validate({ body: createProjectSchema }), projects.create);
  router.get('/:projectId', projects.getOne);
  router.patch('/:projectId', validate({ body: updateProjectSchema }), projects.update);
  router.delete('/:projectId', projects.remove);

  // Project API Keys
  router.get('/:projectId/keys', apiKeys.list);
  router.post(
    '/:projectId/keys',
    validate({ body: createApiKeySchema }),
    apiKeys.create
  );
  router.post('/:projectId/keys/:keyId/regenerate', apiKeys.regenerate);
  router.delete('/:projectId/keys/:keyId', apiKeys.revoke);

  // Project Events
  router.get(
    '/:projectId/events',
    validate({ query: listEventsQuerySchema }),
    events.list
  );
  router.get('/:projectId/events/:eventId', events.getOne);

  // Project Endpoints
  router.get('/:projectId/endpoints', endpoints.listByProject);
  router.post(
    '/:projectId/endpoints',
    validate({ body: createEndpointSchema }),
    endpoints.create
  );

  // Project Deliveries & Analytics
  router.get(
    '/:projectId/deliveries',
    validate({ query: listDeliveriesQuerySchema }),
    deliveries.listByProject
  );
  router.get(
    '/:projectId/analytics',
    validate({ query: analyticsQuerySchema }),
    deliveries.analytics
  );

  // Relay AI (RAG Assistant)
  router.post(
    '/:projectId/ai/ask',
    aiRateLimiter,
    validate({ body: askAiSchema }),
    ai.ask
  );
  router.post('/:projectId/ai/sync', aiRateLimiter, ai.sync);

  return router;
}
