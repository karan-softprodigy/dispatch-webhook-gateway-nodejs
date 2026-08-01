import { AppError } from '../../utils/errors.js';
import { createEvent, findEventByIdempotencyKey, findEventById, listEvents } from './events.repository.js';
import { findActiveSubscriptionsForEventType } from '../subscriptions/subscriptions.repository.js';
import { createDelivery, findDeliveriesForEvent } from '../deliveries/deliveries.repository.js';
import { deliveryQueue } from '../../delivery-engine/queue.js';
import { sseHub } from '../../realtime/sse-hub.js';
import type { Event } from './events.types.js';

export function getRecentEvents(limit: number): Event[] {
  return listEvents(limit);
}

export function getEventOrThrow(id: string): Event {
  const event = findEventById(id);
  if (!event) throw AppError.notFound('Event');
  return event;
}

export function getEventWithDeliveries(id: string) {
  const event = getEventOrThrow(id);
  return { event, deliveries: findDeliveriesForEvent(id) };
}

/**
 * Ingests a new event and fans it out to every active subscription
 * registered for its event type. If an `idempotencyKey` is supplied and an
 * event with that key already exists, the existing event is returned
 * unchanged instead of fanning out a second time — the same guarantee
 * payment and webhook-ingestion APIs give so a client's retried request
 * after a dropped response can't double-fire side effects.
 */
export function ingestEvent(input: { eventType: string; payload: unknown; idempotencyKey?: string | null }): {
  event: Event;
  deliveriesCreated: number;
  deduplicated: boolean;
} {
  if (input.idempotencyKey) {
    const existing = findEventByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      return { event: existing, deliveriesCreated: 0, deduplicated: true };
    }
  }

  const event = createEvent({
    eventType: input.eventType,
    payload: input.payload,
    idempotencyKey: input.idempotencyKey ?? null
  });

  const matchingSubscriptions = findActiveSubscriptionsForEventType(input.eventType);
  for (const subscription of matchingSubscriptions) {
    createDelivery({ eventId: event.id, subscriptionId: subscription.id });
  }

  sseHub.broadcast({ type: 'event.created', data: event });
  if (matchingSubscriptions.length > 0) deliveryQueue.wake();

  return { event, deliveriesCreated: matchingSubscriptions.length, deduplicated: false };
}
