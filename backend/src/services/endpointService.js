import { env } from '../config/env.js';
import { endpointRepository } from '../repositories/endpointRepository.js';
import { eventRepository } from '../repositories/eventRepository.js';
import { deliveryRepository } from '../repositories/deliveryRepository.js';
import { enqueueDeliveryJob } from '../queues/webhookQueue.js';
import { projectService as defaultProjectService } from './projectService.js';
import { encryptSecret, generateSigningSecret } from '../utils/crypto.js';
import { validateWebhookUrl } from '../utils/ssrf.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

export function createEndpointService({
  endpoints = endpointRepository,
  events = eventRepository,
  deliveries = deliveryRepository,
  projects = defaultProjectService,
  validateUrl = validateWebhookUrl,
  enqueueJob = enqueueDeliveryJob,
} = {}) {
  return {
    async listEndpoints(projectId, userId) {
      await projects.assertProjectOwnership(projectId, userId);
      return endpoints.listByProject(projectId);
    },

    async assertEndpointOwnership(endpointId, userId) {
      const endpoint = await endpoints.findByIdWithProject(endpointId);
      if (!endpoint || endpoint.project.userId !== userId) {
        throw new NotFoundError('Webhook endpoint not found', 'ENDPOINT_NOT_FOUND');
      }
      return endpoint;
    },

    async createEndpoint(projectId, userId, { url, description, isActive, eventTypes }) {
      await projects.assertProjectOwnership(projectId, userId);
      const validated = await validateUrl(url, { allowHttp: env.allowHttpWebhooks });

      const signingSecret = generateSigningSecret();
      const signingSecretEncrypted = encryptSecret(signingSecret);

      const endpoint = await endpoints.createWithSubscriptions({
        projectId,
        url: validated.normalizedUrl,
        description: description ?? null,
        signingSecretEncrypted,
        isActive,
        eventTypes,
      });

      return {
        endpoint,
        signingSecret,
      };
    },

    async getEndpoint(endpointId, userId) {
      await this.assertEndpointOwnership(endpointId, userId);
      return endpoints.findPublicById(endpointId);
    },

    async updateEndpoint(endpointId, userId, { url, description, isActive }) {
      await this.assertEndpointOwnership(endpointId, userId);
      const updateData = {};
      if (url !== undefined) {
        const validated = await validateUrl(url, { allowHttp: env.allowHttpWebhooks });
        updateData.url = validated.normalizedUrl;
      }
      if (description !== undefined) updateData.description = description;
      if (isActive !== undefined) updateData.isActive = isActive;

      return endpoints.update(endpointId, updateData);
    },

    async deleteEndpoint(endpointId, userId) {
      await this.assertEndpointOwnership(endpointId, userId);
      await endpoints.delete(endpointId);
      return { deleted: true };
    },

    async testEndpoint(endpointId, userId) {
      const endpoint = await this.assertEndpointOwnership(endpointId, userId);
      await validateUrl(endpoint.url, { allowHttp: env.allowHttpWebhooks });

      const { event } = await events.createWithDeliveries({
        projectId: endpoint.projectId,
        eventType: 'relay.test',
        payload: {
          message: 'Synthetic webhook test event from Relay',
          endpointId: endpoint.id,
          triggeredAt: new Date().toISOString(),
        },
        maxAttempts: 1,
      });

      const delivery = await deliveries.createSingle({
        projectId: endpoint.projectId,
        eventId: event.id,
        endpointId: endpoint.id,
        maxAttempts: 1,
      });

      await enqueueJob({ deliveryId: delivery.id, attemptTarget: 1, delayMs: 0 });
      return {
        eventId: event.id,
        deliveryId: delivery.id,
        status: 'queued',
      };
    },

    async listSubscriptions(endpointId, userId) {
      await this.assertEndpointOwnership(endpointId, userId);
      return endpoints.listSubscriptions(endpointId);
    },

    async createSubscription(endpointId, userId, { eventType }) {
      await this.assertEndpointOwnership(endpointId, userId);
      try {
        return await endpoints.createSubscription({ endpointId, eventType });
      } catch (err) {
        if (err?.code === '23505') {
          throw new ConflictError(
            `Endpoint is already subscribed to ${eventType}`,
            'SUBSCRIPTION_EXISTS'
          );
        }
        throw err;
      }
    },

    async deleteSubscription(subscriptionId, userId) {
      const sub = await endpoints.findSubscriptionWithProject(subscriptionId);
      if (!sub || sub.endpoint.project.userId !== userId) {
        throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');
      }
      await endpoints.deleteSubscription(subscriptionId);
      return { deleted: true };
    },
  };
}

export const endpointService = createEndpointService();
