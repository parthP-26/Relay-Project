import { eventService as defaultEventService } from '../services/eventService.js';

export function createEventController({ service = defaultEventService } = {}) {
  return {
    async ingest(req, res, next) {
      try {
        const headerIdempotencyKey = req.headers['idempotency-key'];
        const idempotencyKey =
          typeof headerIdempotencyKey === 'string' && headerIdempotencyKey.trim()
            ? headerIdempotencyKey.trim()
            : req.body.idempotencyKey;

        const result = await service.ingestEvent({
          projectId: req.project.id,
          eventType: req.body.eventType,
          data: req.body.data,
          idempotencyKey,
        });

        const statusCode = result.deduplicated ? 200 : 202;
        res.status(statusCode).json({
          success: true,
          eventId: result.eventId,
          status: result.status,
          deduplicated: result.deduplicated,
          deliveriesScheduled: result.deliveriesScheduled,
        });
      } catch (err) {
        next(err);
      }
    },

    async list(req, res, next) {
      try {
        const result = await service.listEvents(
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
        const event = await service.getEvent(
          req.params.projectId,
          req.params.eventId,
          req.user.id
        );
        res.status(200).json({ success: true, data: { event } });
      } catch (err) {
        next(err);
      }
    },
  };
}

export const eventController = createEventController();
