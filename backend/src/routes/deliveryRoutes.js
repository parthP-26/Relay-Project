import { Router } from 'express';
import { deliveryController as defaultController } from '../controllers/deliveryController.js';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { manualRetryRateLimiter } from '../middleware/rateLimiter.js';

export function createDeliveryRouter({
  controller = defaultController,
  requireAuth = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.use(requireAuth);
  router.get('/:deliveryId', controller.getOne);
  router.post('/:deliveryId/retry', manualRetryRateLimiter, controller.retry);

  return router;
}
