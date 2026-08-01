import { z } from 'zod';

export const listDeliveriesQuerySchema = z.object({
  status: z.enum(['pending', 'retrying', 'success', 'dead_letter']).optional(),
  subscriptionId: z.string().optional(),
  limit: z.coerce.number().int().positive().max(200).default(50)
});

export const deliveryIdParamsSchema = z.object({
  id: z.string().min(1)
});
