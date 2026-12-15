import { deliveryService as defaultDeliveryService } from '../services/deliveryService.js';

export function createDeliveryController({ service = defaultDeliveryService } = {}) {
  return {
    async listByProject(req, res, next) {
      try {
        const result = await service.listDeliveries(
          req.params.projectId,
          req.user.id,
          req.query
        );
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async getOne(req, res, next) {
      try {
        const delivery = await service.getDelivery(req.params.deliveryId, req.user.id);
        res.status(200).json({ success: true, data: { delivery } });
      } catch (err) {
        next(err);
      }
    },

    async retry(req, res, next) {
      try {
        const result = await service.manualRetry(req.params.deliveryId, req.user.id);
        res.status(202).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async analytics(req, res, next) {
      try {
        const analytics = await service.getAnalytics(
          req.params.projectId,
          req.user.id,
          req.query
        );
        res.status(200).json({ success: true, data: { analytics } });
      } catch (err) {
        next(err);
      }
    },
  };
}

export const deliveryController = createDeliveryController();
