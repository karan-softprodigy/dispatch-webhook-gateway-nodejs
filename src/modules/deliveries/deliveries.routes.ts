import type { FastifyInstance } from 'fastify';
import { deliveryIdParamsSchema, listDeliveriesQuerySchema } from './deliveries.schema.js';
import { getDeliveries, getDeliveryOrThrow, replayDelivery } from './deliveries.service.js';

export async function deliveriesRoutes(app: FastifyInstance) {
  app.get('/', async (request) => {
    const query = listDeliveriesQuerySchema.parse(request.query);
    return { data: getDeliveries(query) };
  });

  app.get('/:id', async (request) => {
    const { id } = deliveryIdParamsSchema.parse(request.params);
    return { data: getDeliveryOrThrow(id) };
  });

  app.post('/:id/replay', async (request) => {
    const { id } = deliveryIdParamsSchema.parse(request.params);
    return { data: replayDelivery(id) };
  });
}
