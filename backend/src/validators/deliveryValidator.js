import { z } from 'zod';

export const listDeliveriesQuerySchema = z.object({
  eventId: z.string().trim().optional(),
  eventType: z.string().trim().optional(),
  status: z
    .enum(['PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'PERMANENTLY_FAILED'])
    .optional(),
  endpointId: z.string().trim().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const analyticsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
