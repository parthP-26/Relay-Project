import { z } from 'zod';

export const EVENT_TYPE_REGEX = /^[a-z0-9]+([._-][a-z0-9]+)*$/i;

export const ingestEventSchema = z.object({
  eventType: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(
      EVENT_TYPE_REGEX,
      'eventType must use alphanumeric segments separated by ., _, or - (e.g., order.created)'
    ),
  data: z.record(z.any()).or(z.array(z.any())),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

export const listEventsQuerySchema = z.object({
  eventType: z.string().trim().optional(),
  search: z.string().trim().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
