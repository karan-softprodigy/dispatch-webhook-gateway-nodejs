import type { FastifyInstance } from 'fastify';
import { createEventSchema, eventIdParamsSchema, listEventsQuerySchema } from './events.schema.js';
import { getEventWithDeliveries, getRecentEvents, ingestEvent } from './events.service.js';

export async function eventsRoutes(app: FastifyInstance) {
  app.get('/', async (request) => {
    const { limit } = listEventsQuerySchema.parse(request.query);
    return { data: getRecentEvents(limit) };
  });

  app.get('/:id', async (request) => {
    const { id } = eventIdParamsSchema.parse(request.params);
    return { data: getEventWithDeliveries(id) };
  });

  app.post('/', async (request, reply) => {
    const body = createEventSchema.parse(request.body);
    const idempotencyKey = request.headers['idempotency-key'];

    const result = ingestEvent({
      eventType: body.type,
      payload: body.payload,
      idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : null
    });

    reply.code(result.deduplicated ? 200 : 201);
    return { data: result };
  });
}
