import crypto from 'node:crypto';
import { env } from '../config/env.js';

const AES_ALGORITHM = 'aes-256-gcm';

function getEncryptionKeyBuffer(secret = env.ENCRYPTION_KEY) {
  if (/^[0-9a-fA-F]{64}$/.test(secret)) {
    return Buffer.from(secret, 'hex');
  }
  return crypto.createHash('sha256').update(String(secret), 'utf8').digest();
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function generateApiKey() {
  const randomPart = crypto.randomBytes(24).toString('hex');
  const plaintextKey = `relay_live_${randomPart}`;
  const keyPrefix = plaintextKey.slice(0, 19);
  const keyHash = sha256(plaintextKey);
  return { plaintextKey, keyPrefix, keyHash };
}

export function generateSigningSecret() {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

export function encryptSecret(plaintext, hexKey = env.ENCRYPTION_KEY) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    AES_ALGORITHM,
    getEncryptionKeyBuffer(hexKey),
    iv
  );
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload, hexKey = env.ENCRYPTION_KEY) {
  const parts = String(payload).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    AES_ALGORITHM,
    getEncryptionKeyBuffer(hexKey),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function signWebhookPayload({ secret, timestamp, rawBody }) {
  const signedContent = `${timestamp}.${rawBody}`;
  const digest = crypto
    .createHmac('sha256', secret)
    .update(signedContent, 'utf8')
    .digest('hex');
  return `v1=${digest}`;
}

export function verifyWebhookSignature({
  secret,
  timestamp,
  rawBody,
  signatureHeader,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (!secret || !timestamp || !signatureHeader) {
    return false;
  }

  const parsedTs = Number(timestamp);
  if (!Number.isFinite(parsedTs)) {
    return false;
  }

  if (Math.abs(nowSeconds - parsedTs) > toleranceSeconds) {
    return false;
  }

  const expected = signWebhookPayload({ secret, timestamp: parsedTs, rawBody });
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signatureHeader), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
