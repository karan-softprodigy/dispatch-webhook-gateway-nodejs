import { z } from 'zod';

export const createEventSchema = z.object({
  type: z
    .string()
    .trim()
    .min(3)
    .regex(/^[a-z0-9]+(\.[a-z0-9]+)+$/, 'Event type should look like "resource.action", e.g. "order.created".'),
  payload: z.record(z.string(), z.unknown()).default({})
});

export const listEventsQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(25)
});

export const eventIdParamsSchema = z.object({
  id: z.string().min(1)
});
