import { config } from '../config/env.js';
import { attemptDelivery } from './dispatcher.js';
import { computeBackoffMs } from './backoff.js';
import { recordFailure, recordSuccess, shouldAllowDelivery } from './circuit-breaker.js';
import { findEventById } from '../modules/events/events.repository.js';
import {
  findDueDeliveries,
  markDeliveryDeadLetter,
  markDeliveryRetrying,
  markDeliverySuccess,
  rescheduleDelivery
} from '../modules/deliveries/deliveries.repository.js';
import { applyCircuitUpdate, findSubscriptionById } from '../modules/subscriptions/subscriptions.repository.js';
import { sseHub } from '../realtime/sse-hub.js';
import type { Delivery } from '../modules/deliveries/deliveries.types.js';

const POLL_INTERVAL_MS = 500;
const CIRCUIT_SKIP_RECHECK_MS = 2000;

/**
 * Polls for due deliveries on a fixed interval rather than using a true
 * priority-queue-plus-timer scheduler. At this project's scale that
 * trade-off is the right one: a 500ms poll adds at most half a second of
 * latency to a retry that's already backing off for seconds-to-minutes, and
 * it avoids the bookkeeping a precise per-delivery timer would need if
 * deliveries can be rescheduled or cancelled out from under it.
 */
class DeliveryQueue {
  private inFlight = 0;
  private timer: NodeJS.Timeout | null = null;

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch((error) => console.error('Delivery queue tick failed:', error));
    }, POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Called right after new deliveries are created so they don't wait for the next poll tick. */
  wake(): void {
    queueMicrotask(() => {
      this.tick().catch((error) => console.error('Delivery queue tick failed:', error));
    });
  }

  private async tick(): Promise<void> {
    const capacity = config.delivery.concurrency - this.inFlight;
    if (capacity <= 0) return;

    const due = findDueDeliveries(capacity);
    for (const delivery of due) {
      this.inFlight += 1;
      this.processDelivery(delivery).finally(() => {
        this.inFlight -= 1;
      });
    }
  }

  private async processDelivery(delivery: Delivery): Promise<void> {
    const subscription = findSubscriptionById(delivery.subscriptionId);
    const event = findEventById(delivery.eventId);

    if (!subscription || !event) {
      // Referenced row is gone (e.g. subscription deleted after the
      // delivery was queued) — push it out far enough that it stops
      // showing up as "due" without deleting delivery history.
      rescheduleDelivery(delivery.id, new Date(Date.now() + 24 * 60 * 60 * 1000));
      return;
    }

    if (!shouldAllowDelivery(subscription, config.delivery)) {
      rescheduleDelivery(delivery.id, new Date(Date.now() + CIRCUIT_SKIP_RECHECK_MS));
      return;
    }

    const result = await attemptDelivery({ event, subscription });

    if (result.success) {
      markDeliverySuccess(delivery.id, result.statusCode!);
      applyCircuitUpdate(subscription.id, recordSuccess());
    } else {
      const attemptCount = delivery.attemptCount + 1;

      if (attemptCount >= config.delivery.retryMaxAttempts) {
        markDeliveryDeadLetter(delivery.id, attemptCount, result.statusCode, result.error ?? 'Unknown error');
      } else {
        const delayMs = computeBackoffMs(attemptCount, config.delivery);
        markDeliveryRetrying(
          delivery.id,
          attemptCount,
          new Date(Date.now() + delayMs),
          result.statusCode,
          result.error ?? 'Unknown error'
        );
      }

      applyCircuitUpdate(subscription.id, recordFailure(subscription, config.delivery));
    }

    sseHub.broadcast({
      type: 'delivery.updated',
      data: { deliveryId: delivery.id, subscriptionId: subscription.id, eventId: event.id, success: result.success }
    });
  }
}

export const deliveryQueue = new DeliveryQueue();
