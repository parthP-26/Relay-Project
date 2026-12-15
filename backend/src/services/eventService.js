import { env } from '../config/env.js';
import { eventRepository } from '../repositories/eventRepository.js';
import { enqueueDeliveryJob } from '../queues/webhookQueue.js';
import { projectService as defaultProjectService } from './projectService.js';
import { NotFoundError } from '../utils/errors.js';
import { redactObject } from '../utils/redact.js';

export function createEventService({
  events = eventRepository,
  projects = defaultProjectService,
  enqueueJob = enqueueDeliveryJob,
} = {}) {
  return {
    async ingestEvent({ projectId, eventType, data, idempotencyKey }) {
      const result = await events.createWithDeliveries({
        projectId,
        eventType,
        payload: data,
        idempotencyKey: idempotencyKey || null,
        maxAttempts: env.WEBHOOK_MAX_ATTEMPTS,
      });

      if (!result.deduplicated && result.deliveries.length > 0) {
        await Promise.all(
          result.deliveries.map((delivery) =>
            enqueueJob({ deliveryId: delivery.id, attemptTarget: 1, delayMs: 0 })
          )
        );
      }

      return {
        eventId: result.event.id,
        status: 'accepted',
        deduplicated: result.deduplicated,
        deliveriesScheduled: result.deliveries.length,
      };
    },

    async listEvents(projectId, userId, filters) {
      await projects.assertProjectOwnership(projectId, userId);
      const result = await events.listByProject(projectId, filters);
      return {
        ...result,
        items: result.items.map((item) => ({
          ...item,
          payload: redactObject(item.payload),
        })),
      };
    },

    async getEvent(projectId, eventId, userId) {
      await projects.assertProjectOwnership(projectId, userId);
      const event = await events.findByIdInProject(eventId, projectId);
      if (!event) {
        throw new NotFoundError('Event not found', 'EVENT_NOT_FOUND');
      }
      return {
        ...event,
        payload: redactObject(event.payload),
      };
    },
  };
}

export const eventService = createEventService();
