import type { FastifyInstance } from 'fastify';
import {
  createSubscriptionSchema,
  subscriptionIdParamsSchema,
  updateSubscriptionSchema
} from './subscriptions.schema.js';
import {
  addSubscription,
  editSubscription,
  getAllSubscriptions,
  getSubscriptionOrThrow,
  removeSubscription
} from './subscriptions.service.js';

export async function subscriptionsRoutes(app: FastifyInstance) {
  app.get('/', async () => ({ data: getAllSubscriptions() }));

  app.get('/:id', async (request) => {
    const { id } = subscriptionIdParamsSchema.parse(request.params);
    return { data: getSubscriptionOrThrow(id) };
  });

  app.post('/', async (request, reply) => {
    const body = createSubscriptionSchema.parse(request.body);
    const subscription = addSubscription(body);
    reply.code(201);
    return { data: subscription };
  });

  app.patch('/:id', async (request) => {
    const { id } = subscriptionIdParamsSchema.parse(request.params);
    const body = updateSubscriptionSchema.parse(request.body);
    return { data: editSubscription(id, body) };
  });

  app.delete('/:id', async (request, reply) => {
    const { id } = subscriptionIdParamsSchema.parse(request.params);
    removeSubscription(id);
    reply.code(204);
  });
}
