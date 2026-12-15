import { Router } from 'express';
import { endpointController as defaultController } from '../controllers/endpointController.js';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createSubscriptionSchema,
  updateEndpointSchema,
} from '../validators/endpointValidator.js';

export function createEndpointRouter({
  controller = defaultController,
  requireAuth = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.use(requireAuth);

  router.get('/:endpointId', controller.getOne);
  router.patch(
    '/:endpointId',
    validate({ body: updateEndpointSchema }),
    controller.update
  );
  router.delete('/:endpointId', controller.remove);
  router.post('/:endpointId/test', controller.test);

  router.get('/:endpointId/subscriptions', controller.listSubscriptions);
  router.post(
    '/:endpointId/subscriptions',
    validate({ body: createSubscriptionSchema }),
    controller.createSubscription
  );

  return router;
}
