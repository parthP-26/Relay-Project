import { ragService as defaultRagService } from '../ai/ragService.js';

export function createAiController({ service = defaultRagService } = {}) {
  return {
    async ask(req, res, next) {
      try {
        const result = await service.askQuestion(
          req.params.projectId,
          req.user.id,
          req.body
        );
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async sync(req, res, next) {
      try {
        const result = await service.syncProjectKnowledge(
          req.params.projectId,
          req.user.id
        );
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },
  };
}

export const aiController = createAiController();
