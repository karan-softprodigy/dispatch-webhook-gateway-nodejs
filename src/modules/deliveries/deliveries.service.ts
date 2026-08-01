import { AppError } from '../../utils/errors.js';
import { findDeliveryById, listDeliveries, requeueDelivery } from './deliveries.repository.js';
import { deliveryQueue } from '../../delivery-engine/queue.js';
import type { Delivery, DeliveryStatus } from './deliveries.types.js';

export function getDeliveries(filter: { status?: DeliveryStatus; subscriptionId?: string; limit: number }): Delivery[] {
  return listDeliveries(filter);
}

export function getDeliveryOrThrow(id: string): Delivery {
  const delivery = findDeliveryById(id);
  if (!delivery) throw AppError.notFound('Delivery');
  return delivery;
}

/**
 * Manually requeues a delivery for an immediate retry — the dashboard's
 * "Replay" button. This does not reset attempt_count, so a delivery replayed
 * out of dead_letter can still reach the max-attempts ceiling again rather
 * than retrying forever.
 */
export function replayDelivery(id: string): Delivery {
  getDeliveryOrThrow(id);
  requeueDelivery(id);
  deliveryQueue.wake();
  return getDeliveryOrThrow(id);
}
