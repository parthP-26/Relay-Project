import { describe, it, expect, vi } from 'vitest';
import { processDeliveryJob } from '../src/workers/deliveryWorker.js';
import { buildDeliveryJobId } from '../src/queues/webhookQueue.js';
import {
  encryptSecret,
  generateSigningSecret,
  verifyWebhookSignature,
} from '../src/utils/crypto.js';

function createFakeDeliveriesRepo(initial) {
  const state = { ...initial, attempts: [] };
  return {
    state,
    async findByIdForWorker() {
      return state;
    },
    async markProcessing() {
      state.status = 'PROCESSING';
    },
    async recordAttemptAndUpdate(data) {
      state.attempts.push(data);
      state.attemptCount = data.attemptNumber;
      state.status = data.nextStatus;
      state.lastStatusCode = data.responseStatusCode;
      state.lastError = data.errorMessage;
      state.nextRetryAt = data.nextRetryAt;
      state.completedAt = data.completedAt;
      return { attempt: data, delivery: state };
    },
  };
}

describe('Webhook Delivery Worker', () => {
  it('delivers signed payload, verifies HMAC, and marks delivery SUCCEEDED', async () => {
    const secret = generateSigningSecret();
    const repo = createFakeDeliveriesRepo({
      id: 'del_1',
      status: 'PENDING',
      attemptCount: 0,
      maxAttempts: 6,
      event: {
        id: 'evt_1',
        eventType: 'order.created',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        payload: { orderId: 'ORD_101', amount: 2500 },
      },
      endpoint: {
        id: 'ep_1',
        url: 'https://receiver.example.com/webhooks',
        isActive: true,
        signingSecretEncrypted: encryptSecret(secret),
      },
    });

    const enqueueJob = vi.fn();
    let capturedRequest = null;

    const result = await processDeliveryJob('del_1', {
      deliveries: repo,
      validateUrl: async (url) => ({
        normalizedUrl: url,
        resolvedAddresses: [{ address: '93.184.216.34', family: 4 }],
      }),
      sendRequest: async (req) => {
        capturedRequest = req;
        return {
          statusCode: 200,
          responseBody: '{"ok":true}',
          responseTimeMs: 42,
          errorMessage: null,
        };
      },
      enqueueJob,
      nowFn: () => 1767225600000,
    });

    expect(result.status).toBe('SUCCEEDED');
    expect(repo.state.status).toBe('SUCCEEDED');
    expect(repo.state.attempts).toHaveLength(1);
    expect(repo.state.attempts[0].requestHeaders['X-Relay-Signature']).toBe('[HMAC_SIGNED]');
    expect(enqueueJob).not.toHaveBeenCalled();

    const validSig = verifyWebhookSignature({
      secret,
      timestamp: capturedRequest.headers['X-Relay-Timestamp'],
      rawBody: capturedRequest.body,
      signatureHeader: capturedRequest.headers['X-Relay-Signature'],
      nowSeconds: 1767225600,
    });
    expect(validSig).toBe(true);
  });

  it('skips duplicate jobs if delivery is already SUCCEEDED', async () => {
    const repo = createFakeDeliveriesRepo({
      id: 'del_done',
      status: 'SUCCEEDED',
      attemptCount: 1,
      maxAttempts: 6,
    });
    const sendRequest = vi.fn();

    const result = await processDeliveryJob('del_done', {
      deliveries: repo,
      sendRequest,
    });

    expect(result.skipped).toBe(true);
    expect(result.reason).toBe('ALREADY_SUCCEEDED');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('schedules retry on 503 failure and stops retrying on 400 permanent failure', async () => {
    const secret = generateSigningSecret();
    const repo503 = createFakeDeliveriesRepo({
      id: 'del_503',
      status: 'PENDING',
      attemptCount: 0,
      maxAttempts: 6,
      event: {
        id: 'evt_2',
        eventType: 'invoice.paid',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        payload: { invoiceId: 'INV_1' },
      },
      endpoint: {
        id: 'ep_2',
        url: 'https://receiver.example.com/webhooks',
        isActive: true,
        signingSecretEncrypted: encryptSecret(secret),
      },
    });

    const enqueueJob = vi.fn();
    const res503 = await processDeliveryJob('del_503', {
      deliveries: repo503,
      validateUrl: async (url) => ({
        normalizedUrl: url,
        resolvedAddresses: [{ address: '93.184.216.34', family: 4 }],
      }),
      sendRequest: async () => ({
        statusCode: 503,
        responseBody: 'Service Unavailable',
        responseTimeMs: 120,
        errorMessage: 'Target responded with HTTP 503',
      }),
      enqueueJob,
    });

    expect(res503.status).toBe('FAILED');
    expect(res503.shouldRetry).toBe(true);
    expect(res503.delayMs).toBe(60000);
    expect(enqueueJob).toHaveBeenCalledWith({
      deliveryId: 'del_503',
      attemptTarget: 2,
      delayMs: 60000,
    });

    // Now test 400 permanent failure
    const repo400 = createFakeDeliveriesRepo({
      ...repo503.state,
      id: 'del_400',
      status: 'PENDING',
      attemptCount: 0,
    });
    const enqueue400 = vi.fn();
    const res400 = await processDeliveryJob('del_400', {
      deliveries: repo400,
      validateUrl: async (url) => ({
        normalizedUrl: url,
        resolvedAddresses: [{ address: '93.184.216.34', family: 4 }],
      }),
      sendRequest: async () => ({
        statusCode: 400,
        responseBody: 'Bad Payload',
        responseTimeMs: 30,
        errorMessage: 'Target responded with HTTP 400',
      }),
      enqueueJob: enqueue400,
    });

    expect(res400.status).toBe('PERMANENTLY_FAILED');
    expect(res400.shouldRetry).toBe(false);
    expect(enqueue400).not.toHaveBeenCalled();
  });

  it('generates BullMQ-safe jobIds without colons', () => {
    const id = buildDeliveryJobId({ deliveryId: 'del_123', attemptTarget: 1 });
    expect(id).toBe('delivery-del_123-attempt-1');
    expect(id).not.toContain(':');

    const manualId = buildDeliveryJobId({
      deliveryId: 'del_123',
      attemptTarget: 2,
      jobIdSuffix: 'manual-999',
    });
    expect(manualId).toBe('delivery-del_123-attempt-2-manual-999');
    expect(manualId).not.toContain(':');
  });
});
