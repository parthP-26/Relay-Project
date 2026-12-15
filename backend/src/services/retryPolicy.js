import { env } from '../config/env.js';

/**
 * Determines whether a failed webhook delivery attempt is eligible for automatic retry.
 * - Network/DNS/Timeout failures (no HTTP status): retryable
 * - 5xx server errors: retryable
 * - 408 Request Timeout & 429 Too Many Requests: retryable
 * - Other 4xx & 3xx (blocked redirects): non-retryable permanent failure
 */
export function isRetryableFailure({ statusCode, errorCode } = {}) {
  if (errorCode === 'SSRF_BLOCKED' || errorCode === 'ENDPOINT_DISABLED') {
    return false;
  }

  if (statusCode === null || statusCode === undefined) {
    return true;
  }

  if (statusCode >= 500 && statusCode <= 599) {
    return true;
  }

  if (statusCode === 408 || statusCode === 429) {
    return true;
  }

  return false;
}

export function computeNextRetry({
  attemptNumber,
  maxAttempts = env.WEBHOOK_MAX_ATTEMPTS,
  retryDelaysMs = env.retryDelaysMs,
  statusCode = null,
  errorCode = null,
  now = Date.now(),
}) {
  const retryable = isRetryableFailure({ statusCode, errorCode });

  if (!retryable || attemptNumber >= maxAttempts) {
    return {
      shouldRetry: false,
      nextStatus: 'PERMANENTLY_FAILED',
      delayMs: null,
      nextRetryAt: null,
    };
  }

  const delayIndex = Math.min(attemptNumber - 1, retryDelaysMs.length - 1);
  const delayMs = retryDelaysMs[Math.max(0, delayIndex)];

  return {
    shouldRetry: true,
    nextStatus: 'FAILED',
    delayMs,
    nextRetryAt: new Date(now + delayMs),
  };
}
