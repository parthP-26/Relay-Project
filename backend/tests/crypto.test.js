import { describe, it, expect } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  generateApiKey,
  generateSigningSecret,
  sha256,
  signWebhookPayload,
  verifyWebhookSignature,
} from '../src/utils/crypto.js';

describe('Crypto & Webhook Signatures', () => {
  it('generates API keys with relay_live_ prefix and deterministic SHA-256 hash', () => {
    const { plaintextKey, keyPrefix, keyHash } = generateApiKey();
    expect(plaintextKey.startsWith('relay_live_')).toBe(true);
    expect(plaintextKey.length).toBeGreaterThan(40);
    expect(keyPrefix).toBe(plaintextKey.slice(0, 19));
    expect(keyHash).toBe(sha256(plaintextKey));
  });

  it('encrypts and decrypts webhook signing secrets with AES-256-GCM', () => {
    const secret = generateSigningSecret();
    expect(secret.startsWith('whsec_')).toBe(true);

    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(encrypted.split(':')).toHaveLength(3);

    const decrypted = decryptSecret(encrypted);
    expect(decrypted).toBe(secret);
  });

  it('signs and verifies webhook payloads with constant-time comparison and timestamp window', () => {
    const secret = generateSigningSecret();
    const rawBody = JSON.stringify({ id: 'evt_1', eventType: 'order.created', data: { total: 100 } });
    const now = 1735689600;

    const sig = signWebhookPayload({ secret, timestamp: now, rawBody });
    expect(sig.startsWith('v1=')).toBe(true);

    expect(
      verifyWebhookSignature({
        secret,
        timestamp: now,
        rawBody,
        signatureHeader: sig,
        nowSeconds: now + 60,
      })
    ).toBe(true);

    // Tampered body must fail
    expect(
      verifyWebhookSignature({
        secret,
        timestamp: now,
        rawBody: rawBody.replace('100', '999'),
        signatureHeader: sig,
        nowSeconds: now + 60,
      })
    ).toBe(false);

    // Expired timestamp (>5 min) must fail
    expect(
      verifyWebhookSignature({
        secret,
        timestamp: now,
        rawBody,
        signatureHeader: sig,
        nowSeconds: now + 301,
      })
    ).toBe(false);
  });
});
