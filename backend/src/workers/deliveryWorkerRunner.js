import { logger } from '../config/logger.js';
import { closeDb } from '../config/db.js';
import { closeWebhookQueue } from '../queues/webhookQueue.js';
import { createDeliveryWorker } from './deliveryWorker.js';

const { close } = createDeliveryWorker();
logger.info('Relay Webhook Delivery Worker started');

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down webhook delivery worker');
  await close();
  await closeWebhookQueue();
  await closeDb();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
