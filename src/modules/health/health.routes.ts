import type { FastifyInstance } from 'fastify';
import { db } from '../../db/index.js';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/api/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));

  // Readiness checks that the database connection is actually usable, not
  // just that the process is up — the distinction matters behind a load
  // balancer that should stop routing traffic to an instance whose DB is
  // unreachable, well before that instance would ever be killed as unhealthy.
  app.get('/api/ready', async (_request, reply) => {
    try {
      db.prepare('SELECT 1').get();
      return { status: 'ready' };
    } catch (error) {
      reply.code(503);
      return { status: 'not_ready', error: (error as Error).message };
    }
  });
}
