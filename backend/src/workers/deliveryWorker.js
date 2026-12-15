import { Worker } from 'bullmq';
import { createRedisConnection } from '../config/redis.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';
import { deliveryRepository } from '../repositories/deliveryRepository.js';
import { decryptSecret, signWebhookPayload } from '../utils/crypto.js';
import { validateWebhookUrl } from '../utils/ssrf.js';
import { redactHeaders, truncateSnippet } from '../utils/redact.js';
import { computeNextRetry } from '../services/retryPolicy.js';
import { enqueueDeliveryJob, WEBHOOK_QUEUE_NAME } from '../queues/webhookQueue.js';
import { sendWebhookRequest } from './webhookHttpClient.js';

export async function processDeliveryJob(
  deliveryId,
  {
    deliveries = deliveryRepository,
    validateUrl = validateWebhookUrl,
    sendRequest = sendWebhookRequest,
    enqueueJob = enqueueDeliveryJob,
    nowFn = () => Date.now(),
  } = {}
) {
  const delivery = await deliveries.findByIdForWorker(deliveryId);
  if (!delivery) {
    logger.warn({ deliveryId }, 'Delivery record not found; skipping job');
    return { skipped: true, reason: 'NOT_FOUND' };
  }

  // Idempotency check: never re-deliver an already succeeded delivery
  if (delivery.status === 'SUCCEEDED') {
    logger.info({ deliveryId }, 'Delivery already succeeded; skipping duplicate job');
    return { skipped: true, reason: 'ALREADY_SUCCEEDED' };
  }

  const nextAttemptNumber = delivery.attemptCount + 1;

  if (!delivery.endpoint?.isActive) {
    const retryPlan = computeNextRetry({
      attemptNumber: nextAttemptNumber,
      maxAttempts: delivery.maxAttempts,
      errorCode: 'ENDPOINT_DISABLED',
      now: nowFn(),
    });

    await deliveries.recordAttemptAndUpdate({
      deliveryId,
      attemptNumber: nextAttemptNumber,
      requestHeaders: {},
      responseStatusCode: null,
      responseTimeMs: 0,
      responseBodySnippet: null,
      errorMessage: 'Webhook endpoint is disabled',
      nextStatus: retryPlan.nextStatus,
      nextRetryAt: null,
      completedAt: new Date(nowFn()),
    });

    return { status: retryPlan.nextStatus, attemptNumber: nextAttemptNumber };
  }

  await deliveries.markProcessing(deliveryId);

  const payloadObject = {
    id: delivery.event.id,
    eventType: delivery.event.eventType,
    createdAt: delivery.event.createdAt.toISOString(),
    data: delivery.event.payload,
  };
  const rawBody = JSON.stringify(payloadObject);
  const timestamp = Math.floor(nowFn() / 1000);

  let resolved;
  try {
    resolved = await validateUrl(delivery.endpoint.url, {
      allowHttp: env.allowHttpWebhooks,
    });
  } catch (err) {
    const retryPlan = computeNextRetry({
      attemptNumber: nextAttemptNumber,
      maxAttempts: delivery.maxAttempts,
      errorCode: 'SSRF_BLOCKED',
      now: nowFn(),
    });

    await deliveries.recordAttemptAndUpdate({
      deliveryId,
      attemptNumber: nextAttemptNumber,
      requestHeaders: {},
      responseStatusCode: null,
      responseTimeMs: 0,
      responseBodySnippet: null,
      errorMessage: `Blocked by SSRF policy: ${err.message}`,
      nextStatus: retryPlan.nextStatus,
      nextRetryAt: null,
      completedAt: new Date(nowFn()),
    });

    return { status: retryPlan.nextStatus, attemptNumber: nextAttemptNumber };
  }

  const signingSecret = decryptSecret(delivery.endpoint.signingSecretEncrypted);
  const signature = signWebhookPayload({
    secret: signingSecret,
    timestamp,
    rawBody,
  });

  const outboundHeaders = {
    'Content-Type': 'application/json',
    'User-Agent': 'Relay-Webhook/1.0',
    'X-Relay-Event-Id': delivery.event.id,
    'X-Relay-Event-Type': delivery.event.eventType,
    'X-Relay-Timestamp': String(timestamp),
    'X-Relay-Signature': signature,
  };

  const result = await sendRequest({
    url: resolved.normalizedUrl,
    headers: outboundHeaders,
    body: rawBody,
    resolvedAddresses: resolved.resolvedAddresses,
    timeoutMs: env.WEBHOOK_TIMEOUT_MS,
  });

  const isSuccess =
    result.statusCode !== null &&
    result.statusCode >= 200 &&
    result.statusCode < 300;

  if (isSuccess) {
    await deliveries.recordAttemptAndUpdate({
      deliveryId,
      attemptNumber: nextAttemptNumber,
      requestHeaders: redactHeaders(outboundHeaders),
      responseStatusCode: result.statusCode,
      responseTimeMs: result.responseTimeMs,
      responseBodySnippet: truncateSnippet(result.responseBody),
      errorMessage: null,
      nextStatus: 'SUCCEEDED',
      nextRetryAt: null,
      completedAt: new Date(nowFn()),
    });

    return {
      status: 'SUCCEEDED',
      attemptNumber: nextAttemptNumber,
      statusCode: result.statusCode,
    };
  }

  const retryPlan = computeNextRetry({
    attemptNumber: nextAttemptNumber,
    maxAttempts: delivery.maxAttempts,
    statusCode: result.statusCode,
    now: nowFn(),
  });

  await deliveries.recordAttemptAndUpdate({
    deliveryId,
    attemptNumber: nextAttemptNumber,
    requestHeaders: redactHeaders(outboundHeaders),
    responseStatusCode: result.statusCode,
    responseTimeMs: result.responseTimeMs,
    responseBodySnippet: truncateSnippet(result.responseBody),
    errorMessage: result.errorMessage || 'Webhook delivery failed',
    nextStatus: retryPlan.nextStatus,
    nextRetryAt: retryPlan.nextRetryAt,
    completedAt: retryPlan.shouldRetry ? null : new Date(nowFn()),
  });

  if (retryPlan.shouldRetry) {
    await enqueueJob({
      deliveryId,
      attemptTarget: nextAttemptNumber + 1,
      delayMs: retryPlan.delayMs,
    });
  }

  return {
    status: retryPlan.nextStatus,
    attemptNumber: nextAttemptNumber,
    statusCode: result.statusCode,
    shouldRetry: retryPlan.shouldRetry,
    delayMs: retryPlan.delayMs,
  };
}

export function createDeliveryWorker() {
  const connection = createRedisConnection();
  const worker = new Worker(
    WEBHOOK_QUEUE_NAME,
    async (job) => processDeliveryJob(job.data.deliveryId),
    {
      connection,
      concurrency: 5,
      stalledInterval: 120000,
      drainDelay: 10,
    }
  );

  worker.on('completed', (job, result) => {
    logger.info({ jobId: job.id, result }, 'Webhook delivery job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, 'Webhook delivery job errored');
  });

  return {
    worker,
    async close() {
      await worker.close();
      await connection.quit();
    },
  };
}
