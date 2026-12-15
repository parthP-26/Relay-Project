import { Router } from 'express';
import { endpointController as defaultController } from '../controllers/endpointController.js';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';

export function createSubscriptionRouter({
  controller = defaultController,
  requireAuth = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.use(requireAuth);
  router.delete('/:subscriptionId', controller.deleteSubscription);

  return router;
}
