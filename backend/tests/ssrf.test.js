import { describe, it, expect } from 'vitest';
import { isBlockedIp, validateWebhookUrl } from '../src/utils/ssrf.js';

describe('SSRF Protection & URL Validation', () => {
  it('blocks private, loopback, link-local, metadata, and IPv6 internal IPs', () => {
    const blocked = [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.5',
      '192.168.1.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
    ];
    for (const ip of blocked) {
      expect(isBlockedIp(ip)).toBe(true);
    }

    expect(isBlockedIp('93.184.216.34')).toBe(false);
    expect(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  it('rejects localhost, internal domains, embedded credentials, and HTTP in prod mode', async () => {
    await expect(validateWebhookUrl('http://localhost:3000/hook')).rejects.toThrow();
    await expect(validateWebhookUrl('https://metadata.google.internal/computeMetadata')).rejects.toThrow();
    await expect(validateWebhookUrl('https://service.internal/webhook')).rejects.toThrow();
    await expect(validateWebhookUrl('https://user:pass@example.com/hook')).rejects.toThrow();
    await expect(
      validateWebhookUrl('http://example.com/hook', {
        allowHttp: false,
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      })
    ).rejects.toThrow();
  });

  it('rejects DNS resolution pointing to private/metadata IP (DNS rebinding guard)', async () => {
    await expect(
      validateWebhookUrl('https://evil-rebind.example.com/hook', {
        allowHttp: false,
        lookupFn: async () => [{ address: '169.254.169.254', family: 4 }],
      })
    ).rejects.toThrow(/restricted/i);
  });

  it('allows valid public HTTPS endpoints', async () => {
    const res = await validateWebhookUrl('https://webhooks.example.com/events', {
      allowHttp: false,
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    expect(res.normalizedUrl).toBe('https://webhooks.example.com/events');
    expect(res.resolvedAddresses[0].address).toBe('93.184.216.34');
  });
});
