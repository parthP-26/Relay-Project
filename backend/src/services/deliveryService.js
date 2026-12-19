import { deliveryRepository } from '../repositories/deliveryRepository.js';
import { projectService as defaultProjectService } from './projectService.js';
import { enqueueDeliveryJob } from '../queues/webhookQueue.js';
import { getRedisClient } from '../config/redis.js';
import { env } from '../config/env.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';
import { redactObject } from '../utils/redact.js';

const ANALYTICS_CACHE_TTL_SECONDS = 15;

export function createDeliveryService({
  deliveries = deliveryRepository,
  projects = defaultProjectService,
  enqueueJob = enqueueDeliveryJob,
  getCache = () => (env.NODE_ENV === 'test' ? null : getRedisClient()),
} = {}) {
  return {
    async listDeliveries(projectId, userId, filters) {
      await projects.assertProjectOwnership(projectId, userId);
      return deliveries.listByProject(projectId, filters);
    },

    async getDelivery(deliveryId, userId) {
      const delivery = await deliveries.findByIdWithDetails(deliveryId);
      if (!delivery || delivery.project.userId !== userId) {
        throw new NotFoundError('Delivery not found', 'DELIVERY_NOT_FOUND');
      }

      const { project: _project, ...rest } = delivery;
      return {
        ...rest,
        event: {
          ...rest.event,
          payload: redactObject(rest.event.payload),
        },
      };
    },

    async manualRetry(deliveryId, userId) {
      const delivery = await deliveries.findByIdWithDetails(deliveryId);
      if (!delivery || delivery.project.userId !== userId) {
        throw new NotFoundError('Delivery not found', 'DELIVERY_NOT_FOUND');
      }

      if (delivery.status === 'SUCCEEDED') {
        throw new ConflictError(
          'Cannot retry a delivery that already succeeded',
          'DELIVERY_ALREADY_SUCCEEDED'
        );
      }

      if (delivery.status === 'PROCESSING') {
        throw new ConflictError(
          'Delivery is currently being processed',
          'DELIVERY_IN_PROGRESS'
        );
      }

      const updated = await deliveries.resetForManualRetry(deliveryId);
      await enqueueJob({
        deliveryId: updated.id,
        attemptTarget: updated.attemptCount + 1,
        delayMs: 0,
        jobIdSuffix: `manual-${Date.now()}`,
      });

      return {
        deliveryId: updated.id,
        status: updated.status,
        queued: true,
      };
    },

    async getAnalytics(projectId, userId, { from, to } = {}) {
      // Authorization MUST always run before checking cache!
      await projects.assertProjectOwnership(projectId, userId);

      const cacheKey = `relay:analytics:${projectId}:${from || 'default'}:${to || 'now'}`;
      const cache = getCache();

      if (cache) {
        try {
          const cached = await cache.get(cacheKey);
          if (cached) {
            return JSON.parse(cached);
          }
        } catch {
          // Non-fatal cache miss
        }
      }

      const analytics = await deliveries.getProjectAnalytics(projectId, { from, to });

      if (cache) {
        try {
          await cache.set(cacheKey, JSON.stringify(analytics), 'EX', ANALYTICS_CACHE_TTL_SECONDS);
        } catch {
          // Non-fatal cache write failure
        }
      }

      return analytics;
    },
  };
}

export const deliveryService = createDeliveryService();
