import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { verifySignature } from '../../delivery-engine/signature.js';

const queryParamsSchema = z.object({
  failRate: z.coerce.number().min(0).max(1).default(0),
  latencyMs: z.coerce.number().min(0).max(10000).default(0),
  secret: z.string().optional()
});

/**
 * Stands in for "your subscriber's server" so the whole delivery pipeline —
 * including retries, backoff, and the circuit breaker — can be exercised
 * end-to-end without standing up a second service. Point a subscription's
 * targetUrl at this route with query params to control its behavior, e.g.
 * `/mock-receiver?failRate=0.4&latencyMs=500&secret=whsec_...`.
 */
export async function mockReceiverRoutes(app: FastifyInstance) {
  app.post('/mock-receiver', async (request, reply) => {
    const { failRate, latencyMs, secret } = queryParamsSchema.parse(request.query);

    if (latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, latencyMs));
    }

    if (secret) {
      const rawBody = JSON.stringify(request.body);
      const signatureHeader = request.headers['dispatch-signature'];
      const result = verifySignature(rawBody, signatureHeader as string | undefined, secret);
      if (!result.valid) {
        reply.code(401);
        return { error: `Signature verification failed: ${result.reason}` };
      }
    }

    if (Math.random() < failRate) {
      reply.code(503);
      return { error: 'Simulated failure (this endpoint was configured with failRate > 0).' };
    }

    reply.code(200);
    return { received: true };
  });
}
