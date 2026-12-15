import dns from 'node:dns/promises';
import net from 'node:net';
import { ValidationError } from './errors.js';
import { env } from '../config/env.js';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
]);

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inCidr4(ipInt, baseStr, prefixLen) {
  const baseInt = ipv4ToInt(baseStr);
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isBlockedIp(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return true;
  const ip = rawIp.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();

  const version = net.isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const ipInt = ipv4ToInt(ip);
    if (ipInt === null) return true;

    const blockedRanges = [
      ['0.0.0.0', 8],       // "This" network
      ['10.0.0.0', 8],      // RFC1918 private
      ['100.64.0.0', 10],   // CGNAT
      ['127.0.0.0', 8],     // Loopback
      ['169.254.0.0', 16],  // Link-local & cloud metadata (169.254.169.254)
      ['172.16.0.0', 12],   // RFC1918 private
      ['192.0.0.0', 24],    // IETF protocol assignments
      ['192.0.2.0', 24],    // TEST-NET-1
      ['192.168.0.0', 16],  // RFC1918 private
      ['198.18.0.0', 15],   // Benchmarking
      ['198.51.100.0', 24], // TEST-NET-2
      ['203.0.113.0', 24],  // TEST-NET-3
      ['224.0.0.0', 4],     // Multicast
      ['240.0.0.0', 4],     // Reserved / Broadcast
    ];

    return blockedRanges.some(([base, prefix]) => inCidr4(ipInt, base, prefix));
  }

  // IPv6 checks
  if (ip === '::' || ip === '::1') return true;

  // IPv4-mapped IPv6 addresses (e.g., ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice('::ffff:'.length);
    if (net.isIPv4(tail)) {
      return isBlockedIp(tail);
    }
    const hexGroups = tail.split(':');
    if (hexGroups.length === 2) {
      const hi = parseInt(hexGroups[0], 16);
      const lo = parseInt(hexGroups[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIp(ipv4);
      }
    }
  }

  // Unique local addresses (fc00::/7 -> fc.. or fd..)
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true;

  // Link-local (fe80::/10 -> fe8., fe9., fea., feb.)
  if (/^fe[89ab]/.test(ip)) return true;

  // Multicast (ff00::/8)
  if (ip.startsWith('ff')) return true;

  return false;
}

export async function validateWebhookUrl(
  urlString,
  {
    allowHttp = env.allowHttpWebhooks,
    lookupFn = (hostname) => dns.lookup(hostname, { all: true }),
  } = {}
) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new ValidationError('Webhook URL must be a valid URL');
  }

  const allowedProtocols = allowHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new ValidationError(
      allowHttp
        ? 'Webhook URL must use http:// or https://'
        : 'Webhook URL must use https:// in production'
    );
  }

  if (parsed.username || parsed.password) {
    throw new ValidationError('Webhook URL must not contain embedded credentials');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    throw new ValidationError('Webhook URL must contain a valid hostname');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new ValidationError('Webhook URL targets a restricted internal hostname');
  }

  const cleanHost = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(cleanHost) !== 0) {
    if (isBlockedIp(cleanHost)) {
      throw new ValidationError('Webhook URL targets a restricted or private IP address');
    }
    return {
      normalizedUrl: parsed.toString(),
      hostname: cleanHost,
      resolvedAddresses: [{ address: cleanHost, family: net.isIP(cleanHost) }],
    };
  }

  let addresses;
  try {
    addresses = await lookupFn(hostname);
  } catch {
    throw new ValidationError('Webhook hostname could not be resolved via DNS');
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new ValidationError('Webhook hostname did not resolve to any IP address');
  }

  for (const record of addresses) {
    if (isBlockedIp(record.address)) {
      throw new ValidationError(
        'Webhook URL resolves to a restricted private, loopback, or metadata IP address'
      );
    }
  }

  return {
    normalizedUrl: parsed.toString(),
    hostname,
    resolvedAddresses: addresses,
  };
}

export function createPinnedDnsLookup(validatedAddresses) {
  const first = validatedAddresses[0];
  return (_hostname, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    if (options && typeof options === 'object' && options.all) {
      return cb(
        null,
        validatedAddresses.map((entry) => ({
          address: entry.address,
          family: entry.family || net.isIP(entry.address) || 4,
        }))
      );
    }
    return cb(null, first.address, first.family || net.isIP(first.address) || 4);
  };
}
