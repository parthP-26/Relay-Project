import { apiKeyService as defaultApiKeyService } from '../services/apiKeyService.js';

export function createApiKeyController({ service = defaultApiKeyService } = {}) {
  return {
    async list(req, res, next) {
      try {
        const keys = await service.listKeys(req.params.projectId, req.user.id);
        res.status(200).json({ success: true, data: { keys } });
      } catch (err) {
        next(err);
      }
    },

    async create(req, res, next) {
      try {
        const result = await service.createKey(
          req.params.projectId,
          req.user.id,
          req.body
        );
        res.status(201).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async regenerate(req, res, next) {
      try {
        const result = await service.regenerateKey(
          req.params.projectId,
          req.params.keyId,
          req.user.id
        );
        res.status(201).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async revoke(req, res, next) {
      try {
        const apiKey = await service.revokeKey(
          req.params.projectId,
          req.params.keyId,
          req.user.id
        );
        res.status(200).json({ success: true, data: { apiKey } });
      } catch (err) {
        next(err);
      }
    },
  };
}

export const apiKeyController = createApiKeyController();
