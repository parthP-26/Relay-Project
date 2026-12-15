import { sha256 } from '../utils/crypto.js';
import { UnauthorizedError } from '../utils/errors.js';
import { apiKeyRepository } from '../repositories/apiKeyRepository.js';

export function extractApiKey(req) {
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token.startsWith('relay_')) {
      return token;
    }
  }
  return null;
}

export function createApiKeyMiddleware({ apiKeys = apiKeyRepository } = {}) {
  return async function requireApiKey(req, _res, next) {
    try {
      const rawKey = extractApiKey(req);
      if (!rawKey || !rawKey.startsWith('relay_')) {
        throw new UnauthorizedError('Missing or malformed API key', 'INVALID_API_KEY');
      }

      const keyHash = sha256(rawKey);
      const record = await apiKeys.findActiveByHash(keyHash);
      if (!record || record.revokedAt) {
        throw new UnauthorizedError('Invalid or revoked API key', 'INVALID_API_KEY');
      }

      req.apiKey = {
        id: record.id,
        projectId: record.projectId,
        keyPrefix: record.keyPrefix,
        name: record.name,
      };
      req.project = record.project;

      // Update lastUsedAt asynchronously so ingestion latency is unaffected
      apiKeys.touchLastUsed(record.id).catch(() => {});

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireApiKey = createApiKeyMiddleware();
