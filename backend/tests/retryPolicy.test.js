import { describe, it, expect } from 'vitest';
import { computeNextRetry, isRetryableFailure } from '../src/services/retryPolicy.js';

describe('Retry Policy & Backoff Schedule', () => {
  it('classifies retryable vs permanent failures accurately', () => {
    expect(isRetryableFailure({ statusCode: null })).toBe(true); // timeout/DNS
    expect(isRetryableFailure({ statusCode: 500 })).toBe(true);
    expect(isRetryableFailure({ statusCode: 503 })).toBe(true);
    expect(isRetryableFailure({ statusCode: 429 })).toBe(true);
    expect(isRetryableFailure({ statusCode: 408 })).toBe(true);

    expect(isRetryableFailure({ statusCode: 400 })).toBe(false);
    expect(isRetryableFailure({ statusCode: 401 })).toBe(false);
    expect(isRetryableFailure({ statusCode: 404 })).toBe(false);
    expect(isRetryableFailure({ statusCode: 302 })).toBe(false);
    expect(isRetryableFailure({ errorCode: 'SSRF_BLOCKED' })).toBe(false);
  });

  it('follows the 1m, 5m, 15m, 30m, 1h schedule and marks permanently failed after max attempts', () => {
    const delays = [60000, 300000, 900000, 1800000, 3600000];
    const now = 1_700_000_000_000;

    for (let attempt = 1; attempt <= 5; attempt++) {
      const plan = computeNextRetry({
        attemptNumber: attempt,
        maxAttempts: 6,
        retryDelaysMs: delays,
        statusCode: 502,
        now,
      });
      expect(plan.shouldRetry).toBe(true);
      expect(plan.nextStatus).toBe('FAILED');
      expect(plan.delayMs).toBe(delays[attempt - 1]);
    }

    const finalPlan = computeNextRetry({
      attemptNumber: 6,
      maxAttempts: 6,
      retryDelaysMs: delays,
      statusCode: 502,
      now,
    });
    expect(finalPlan.shouldRetry).toBe(false);
    expect(finalPlan.nextStatus).toBe('PERMANENTLY_FAILED');
    expect(finalPlan.nextRetryAt).toBeNull();
  });

  it('does not schedule retries for permanent 4xx errors', () => {
    const plan = computeNextRetry({
      attemptNumber: 1,
      maxAttempts: 6,
      statusCode: 404,
    });
    expect(plan.shouldRetry).toBe(false);
    expect(plan.nextStatus).toBe('PERMANENTLY_FAILED');
  });
});
