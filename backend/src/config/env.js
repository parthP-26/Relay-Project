import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const DEFAULT_DEV_JWT_SECRET =
  'relay_dev_only_jwt_secret_change_in_production_minimum_32_chars';
const DEFAULT_DEV_ENCRYPTION_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function normalizeOrigin(value) {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_URL: z.string().url().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  FRONTEND_HOST: z.string().optional(),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgres://relay:relay_dev_password@localhost:5432/relay_db?sslmode=disable'),
  DATABASE_SSL: z.enum(['auto', 'true', 'false']).default('auto'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32).default(DEFAULT_DEV_JWT_SECRET),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ENCRYPTION_KEY: z.string().min(32).default(DEFAULT_DEV_ENCRYPTION_KEY),
  WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
  WEBHOOK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(6),
  WEBHOOK_RETRY_DELAYS_MS: z
    .string()
    .default('60000,300000,900000,1800000,3600000'),
  ALLOW_HTTP_WEBHOOKS: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  RATE_LIMIT_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val !== 'false'),
  EMBEDDED_WORKER: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  AI_PROVIDER: z.enum(['openai', 'compatible', 'mock']).default('mock'),
  AI_API_KEY: z.string().optional().default(''),
  AI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  AI_CHAT_MODEL: z.string().default('gpt-4o-mini'),
  AI_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  AI_EMBEDDING_DIMENSIONS: z.coerce.number().int().min(8).max(3072).default(1536),
});

export function parseEnv(rawEnv = process.env) {
  const parsed = envSchema.parse(rawEnv);

  if (parsed.NODE_ENV === 'production') {
    if (!rawEnv.JWT_SECRET || rawEnv.JWT_SECRET === DEFAULT_DEV_JWT_SECRET) {
      throw new Error('JWT_SECRET must be explicitly configured in production');
    }
    if (!rawEnv.ENCRYPTION_KEY || rawEnv.ENCRYPTION_KEY === DEFAULT_DEV_ENCRYPTION_KEY) {
      throw new Error('ENCRYPTION_KEY must be explicitly configured in production');
    }
    if (!rawEnv.DATABASE_URL) {
      throw new Error('DATABASE_URL must be explicitly configured in production');
    }
  }

  const retryDelaysMs = parsed.WEBHOOK_RETRY_DELAYS_MS.split(',')
    .map((item) => Number(item.trim()))
    .filter((num) => Number.isFinite(num) && num >= 0);

  const corsOrigins = [
    ...parsed.CORS_ORIGINS.split(',').map(normalizeOrigin),
    ...(parsed.FRONTEND_HOST ? [normalizeOrigin(parsed.FRONTEND_HOST)] : []),
  ].filter(Boolean);

  const appUrl =
    parsed.APP_URL ||
    rawEnv.RENDER_EXTERNAL_URL ||
    `http://localhost:${parsed.PORT}`;

  return {
    ...parsed,
    APP_URL: appUrl,
    allowHttpWebhooks:
      parsed.ALLOW_HTTP_WEBHOOKS ?? parsed.NODE_ENV !== 'production',
    embeddedWorker: Boolean(parsed.EMBEDDED_WORKER),
    corsOrigins: [...new Set(corsOrigins)],
    retryDelaysMs:
      retryDelaysMs.length > 0
        ? retryDelaysMs
        : [60000, 300000, 900000, 1800000, 3600000],
  };
}

export const env = parseEnv(process.env);
