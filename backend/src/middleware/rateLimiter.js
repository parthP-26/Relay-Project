import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env } from '../config/env.js';
import { getRedisClient } from '../config/redis.js';

function buildStore(prefix) {
  if (env.NODE_ENV === 'test' || !env.RATE_LIMIT_ENABLED) {
    return undefined;
  }
  try {
    const client = getRedisClient();
    return new RedisStore({
      prefix: `relay:rl:${prefix}:`,
      sendCommand: (...args) => client.call(...args),
    });
  } catch {
    return undefined;
  }
}

export function createRateLimiter({
  windowMs,
  max,
  prefix,
  keyGenerator,
  message = 'Too many requests, please try again later.',
  skip = () => env.NODE_ENV === 'test' && !env.RATE_LIMIT_ENABLED,
}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    passOnStoreError: true,
    store: buildStore(prefix),
    keyGenerator,
    skip,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
        },
      });
    },
  });
}

export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  prefix: 'login',
  keyGenerator: (req) => `${req.ip}:${String(req.body?.email || '').toLowerCase()}`,
  message: 'Too many login attempts. Please wait 15 minutes before trying again.',
});

export const eventIngestRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  prefix: 'ingest',
  keyGenerator: (req) => req.apiKey?.projectId || req.ip,
  message: 'Event ingestion rate limit exceeded for this project.',
});

export const manualRetryRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  prefix: 'retry',
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'Manual retry rate limit exceeded. Please wait a minute.',
});

export const generalApiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 240,
  prefix: 'api',
  keyGenerator: (req) => req.user?.id || req.ip,
});

export const aiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  prefix: 'ai',
  keyGenerator: (req) => req.user?.id || req.ip,
  message: 'AI assistant rate limit exceeded. Please wait a minute.',
});
