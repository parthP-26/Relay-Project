import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeDb } from './config/db.js';
import { closeRedisClient } from './config/redis.js';
import { closeWebhookQueue } from './queues/webhookQueue.js';
import { createDeliveryWorker } from './workers/deliveryWorker.js';

const app = createApp();
let embeddedWorker = null;

if (env.embeddedWorker) {
  embeddedWorker = createDeliveryWorker();
  logger.info('Embedded BullMQ webhook delivery worker started');
}

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, embeddedWorker: env.embeddedWorker },
    `Relay API listening on ${env.APP_URL}`
  );
});

async function shutdown(signal) {
  logger.info({ signal }, 'Graceful shutdown initiated');
  server.close(async () => {
    if (embeddedWorker) {
      await embeddedWorker.close();
    }
    await closeWebhookQueue();
    await closeRedisClient();
    await closeDb();
    logger.info('Relay API shut down cleanly');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
