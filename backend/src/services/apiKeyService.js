import { apiKeyRepository } from '../repositories/apiKeyRepository.js';
import { projectService as defaultProjectService } from './projectService.js';
import { generateApiKey } from '../utils/crypto.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

export function createApiKeyService({
  apiKeys = apiKeyRepository,
  projects = defaultProjectService,
} = {}) {
  return {
    async listKeys(projectId, userId) {
      await projects.assertProjectOwnership(projectId, userId);
      return apiKeys.listByProject(projectId);
    },

    async createKey(projectId, userId, { name }) {
      await projects.assertProjectOwnership(projectId, userId);
      const { plaintextKey, keyPrefix, keyHash } = generateApiKey();
      const apiKey = await apiKeys.create({
        projectId,
        name: name.trim(),
        keyPrefix,
        keyHash,
      });

      // Plaintext key is returned ONLY once here and never persisted
      return { apiKey, plaintextKey };
    },

    async revokeKey(projectId, keyId, userId) {
      await projects.assertProjectOwnership(projectId, userId);
      const existing = await apiKeys.findByIdInProject(keyId, projectId);
      if (!existing) {
        throw new NotFoundError('API key not found', 'API_KEY_NOT_FOUND');
      }
      if (existing.revokedAt) {
        throw new ConflictError('API key is already revoked', 'API_KEY_ALREADY_REVOKED');
      }
      return apiKeys.revoke(keyId);
    },

    async regenerateKey(projectId, keyId, userId) {
      await projects.assertProjectOwnership(projectId, userId);
      const existing = await apiKeys.findByIdInProject(keyId, projectId);
      if (!existing) {
        throw new NotFoundError('API key not found', 'API_KEY_NOT_FOUND');
      }
      const { plaintextKey, keyPrefix, keyHash } = generateApiKey();
      const apiKey = await apiKeys.regenerate({
        oldKeyId: keyId,
        projectId,
        name: existing.name,
        keyPrefix,
        keyHash,
      });
      return { apiKey, plaintextKey };
    },
  };
}

export const apiKeyService = createApiKeyService();
