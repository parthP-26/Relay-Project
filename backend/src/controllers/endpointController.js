import { endpointService as defaultEndpointService } from '../services/endpointService.js';

export function createEndpointController({ service = defaultEndpointService } = {}) {
  return {
    async listByProject(req, res, next) {
      try {
        const endpoints = await service.listEndpoints(req.params.projectId, req.user.id);
        res.status(200).json({ success: true, data: { endpoints } });
      } catch (err) {
        next(err);
      }
    },

    async create(req, res, next) {
      try {
        const result = await service.createEndpoint(
          req.params.projectId,
          req.user.id,
          req.body
        );
        res.status(201).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async getOne(req, res, next) {
      try {
        const endpoint = await service.getEndpoint(req.params.endpointId, req.user.id);
        res.status(200).json({ success: true, data: { endpoint } });
      } catch (err) {
        next(err);
      }
    },

    async update(req, res, next) {
      try {
        const endpoint = await service.updateEndpoint(
          req.params.endpointId,
          req.user.id,
          req.body
        );
        res.status(200).json({ success: true, data: { endpoint } });
      } catch (err) {
        next(err);
      }
    },

    async remove(req, res, next) {
      try {
        await service.deleteEndpoint(req.params.endpointId, req.user.id);
        res.status(200).json({ success: true, message: 'Endpoint deleted successfully' });
      } catch (err) {
        next(err);
      }
    },

    async test(req, res, next) {
      try {
        const result = await service.testEndpoint(req.params.endpointId, req.user.id);
        res.status(202).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async listSubscriptions(req, res, next) {
      try {
        const subscriptions = await service.listSubscriptions(
          req.params.endpointId,
          req.user.id
        );
        res.status(200).json({ success: true, data: { subscriptions } });
      } catch (err) {
        next(err);
      }
    },

    async createSubscription(req, res, next) {
      try {
        const subscription = await service.createSubscription(
          req.params.endpointId,
          req.user.id,
          req.body
        );
        res.status(201).json({ success: true, data: { subscription } });
      } catch (err) {
        next(err);
      }
    },

    async deleteSubscription(req, res, next) {
      try {
        await service.deleteSubscription(req.params.subscriptionId, req.user.id);
        res.status(200).json({ success: true, message: 'Subscription removed' });
      } catch (err) {
        next(err);
      }
    },
  };
}

export const endpointController = createEndpointController();
