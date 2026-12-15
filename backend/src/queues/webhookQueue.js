import { Queue } from 'bullmq';
import { createRedisConnection } from '../config/redis.js';
import { logger } from '../config/logger.js';

export const WEBHOOK_QUEUE_NAME = 'relay-webhook-deliveries';

let queueInstance = null;
let queueConnection = null;

export function getWebhookQueue() {
  if (!queueInstance) {
    queueConnection = createRedisConnection();
    queueInstance = new Queue(WEBHOOK_QUEUE_NAME, {
      connection: queueConnection,
      defaultJobOptions: {
        attempts: 1, // Retries are explicitly scheduled with custom backoff & eligibility rules
        removeOnComplete: { count: 500 },
        removeOnFail: { count: 1000 },
      },
    });
  }
  return queueInstance;
}

export async function enqueueDeliveryJob({ deliveryId, attemptTarget = 1, delayMs = 0 }) {
  const queue = getWebhookQueue();
  const jobId = `delivery:${deliveryId}:attempt:${attemptTarget}`;
  await queue.add(
    'deliver-webhook',
    { deliveryId, attemptTarget },
    {
      jobId,
      delay: Math.max(0, delayMs),
    }
  );
  logger.debug({ deliveryId, attemptTarget, delayMs }, 'Enqueued webhook delivery job');
}

export async function closeWebhookQueue() {
  if (queueInstance) {
    await queueInstance.close();
    queueInstance = null;
  }
  if (queueConnection) {
    await queueConnection.quit();
    queueConnection = null;
  }
}
