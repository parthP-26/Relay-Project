import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let redisClient = null;

export function createRedisConnection(options = {}) {
  const useTls = env.REDIS_URL.startsWith('rediss://');
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
    ...(useTls ? { tls: { rejectUnauthorized: false } } : {}),
    ...options,
  });

  client.on('error', (err) => {
    logger.warn({ err: err.message }, 'Redis connection error');
  });

  return client;
}

export function getRedisClient() {
  if (!redisClient) {
    // HTTP rate limiting and caching must fail fast so requests never hang if Redis is cold
    redisClient = createRedisConnection({
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      commandTimeout: 2000,
      enableOfflineQueue: false,
    });
  }
  return redisClient;
}

export async function closeRedisClient() {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
  }
}
