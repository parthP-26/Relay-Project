import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';
import { env } from '../config/env.js';
import { createPinnedDnsLookup } from '../utils/ssrf.js';

const MAX_RESPONSE_BYTES = 4096;

export function sendWebhookRequest({
  url,
  headers,
  body,
  resolvedAddresses,
  timeoutMs = env.WEBHOOK_TIMEOUT_MS,
}) {
  return new Promise((resolve) => {
    const start = performance.now();
    const parsed = new URL(url);
    const transport = parsed.protocol === 'https:' ? https : http;

    const options = {
      method: 'POST',
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      headers: {
        ...headers,
        'Content-Length': Buffer.byteLength(body, 'utf8'),
      },
      timeout: timeoutMs,
      ...(resolvedAddresses?.length
        ? { lookup: createPinnedDnsLookup(resolvedAddresses) }
        : {}),
    };

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve({
        ...result,
        responseTimeMs: Math.max(1, Math.round(performance.now() - start)),
      });
    };

    const req = transport.request(options, (res) => {
      const chunks = [];
      let totalBytes = 0;

      res.on('data', (chunk) => {
        if (totalBytes < MAX_RESPONSE_BYTES) {
          const remaining = MAX_RESPONSE_BYTES - totalBytes;
          chunks.push(chunk.subarray(0, remaining));
          totalBytes += chunk.length;
        }
      });

      res.on('end', () => {
        const responseBody = Buffer.concat(chunks).toString('utf8');
        finish({
          statusCode: res.statusCode || 0,
          responseBody,
          errorMessage:
            res.statusCode >= 300 && res.statusCode < 400
              ? `Blocked HTTP redirect (${res.statusCode})`
              : res.statusCode >= 400
                ? `Target responded with HTTP ${res.statusCode}`
                : null,
        });
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      finish({
        statusCode: null,
        responseBody: null,
        errorMessage: err?.message || 'Network request failed',
      });
    });

    req.write(body);
    req.end();
  });
}
