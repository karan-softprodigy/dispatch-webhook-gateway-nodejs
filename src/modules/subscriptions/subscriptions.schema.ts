import { z } from 'zod';

export const createSubscriptionSchema = z.object({
  name: z.string().trim().min(2).max(80),
  targetUrl: z.string().url(),
  eventTypes: z.array(z.string().trim().min(1)).min(1)
});

export const updateSubscriptionSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  targetUrl: z.string().url().optional(),
  eventTypes: z.array(z.string().trim().min(1)).min(1).optional(),
  status: z.enum(['active', 'paused']).optional()
});

export const subscriptionIdParamsSchema = z.object({
  id: z.string().min(1)
});
