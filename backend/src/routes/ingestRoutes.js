import { Router } from 'express';
import { eventController as defaultEventController } from '../controllers/eventController.js';
import { requireApiKey as defaultRequireApiKey } from '../middleware/apiKeyAuth.js';
import { eventIngestRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { ingestEventSchema } from '../validators/eventValidator.js';

export function createIngestRouter({
  controller = defaultEventController,
  requireApiKey = defaultRequireApiKey,
} = {}) {
  const router = Router();

  router.post(
    '/events',
    requireApiKey,
    eventIngestRateLimiter,
    validate({ body: ingestEventSchema }),
    controller.ingest
  );

  return router;
}
