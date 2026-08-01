import type { FastifyInstance } from 'fastify';
import { sseHub } from './sse-hub.js';

export async function streamRoutes(app: FastifyInstance) {
  app.get('/api/stream', async (request, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    reply.raw.write('retry: 2000\n\n');

    sseHub.addClient(reply);

    request.raw.on('close', () => {
      sseHub.removeClient(reply);
    });

    // Keep the handler's promise pending — the response stays open until
    // the client disconnects, at which point the 'close' listener above
    // handles cleanup. Fastify won't try to send its own response body
    // since we've already taken over `reply.raw` directly.
    return new Promise(() => {});
  });
}
