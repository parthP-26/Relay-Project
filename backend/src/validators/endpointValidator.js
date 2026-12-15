import { z } from 'zod';
import { EVENT_TYPE_REGEX } from './eventValidator.js';

const eventTypeString = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(EVENT_TYPE_REGEX, 'Invalid eventType format');

export const createEndpointSchema = z.object({
  url: z.string().trim().url('Valid webhook URL is required').max(2048),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional().default(true),
  eventTypes: z.array(eventTypeString).max(50).optional().default([]),
});

export const updateEndpointSchema = z
  .object({
    url: z.string().trim().url('Valid webhook URL is required').max(2048).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.url !== undefined ||
      data.description !== undefined ||
      data.isActive !== undefined,
    { message: 'At least one field must be provided to update' }
  );

export const createSubscriptionSchema = z.object({
  eventType: eventTypeString,
});
