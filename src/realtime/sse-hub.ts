import type { FastifyReply } from 'fastify';

export interface DispatchEvent {
  type: 'event.created' | 'delivery.updated' | 'subscription.updated';
  data: unknown;
}

/**
 * A minimal SSE broadcaster: each connected dashboard tab holds its response
 * stream open, and every update from the delivery engine is written to all
 * of them. SSE is a better fit here than WebSockets — it's one-directional
 * (server to dashboard only), rides on plain HTTP, and needs no extra
 * dependency since Node's http response stream is all it takes.
 */
class SseHub {
  private clients = new Set<FastifyReply>();

  addClient(reply: FastifyReply): void {
    this.clients.add(reply);
  }

  removeClient(reply: FastifyReply): void {
    this.clients.delete(reply);
  }

  broadcast(event: DispatchEvent): void {
    const payload = `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`;
    for (const client of this.clients) {
      client.raw.write(payload);
    }
  }

  get connectionCount(): number {
    return this.clients.size;
  }
}

export const sseHub = new SseHub();
