import { randomBytes } from 'node:crypto';
import { AppError } from '../../utils/errors.js';
import {
  applyCircuitUpdate,
  createSubscription,
  deleteSubscription,
  findSubscriptionById,
  listSubscriptions,
  updateSubscription
} from './subscriptions.repository.js';
import { recordSuccess } from '../../delivery-engine/circuit-breaker.js';
import type { Subscription } from './subscriptions.types.js';

function generateSigningSecret(): string {
  return `whsec_${randomBytes(24).toString('hex')}`;
}

export function getAllSubscriptions(): Subscription[] {
  return listSubscriptions();
}

export function getSubscriptionOrThrow(id: string): Subscription {
  const subscription = findSubscriptionById(id);
  if (!subscription) throw AppError.notFound('Subscription');
  return subscription;
}

export function addSubscription(input: { name: string; targetUrl: string; eventTypes: string[] }): Subscription {
  return createSubscription({ ...input, secret: generateSigningSecret() });
}

export function editSubscription(
  id: string,
  input: { name?: string; targetUrl?: string; eventTypes?: string[]; status?: 'active' | 'paused' }
): Subscription {
  const existing = getSubscriptionOrThrow(id);

  const updated = updateSubscription(id, {
    name: input.name ?? existing.name,
    targetUrl: input.targetUrl ?? existing.targetUrl,
    eventTypes: input.eventTypes ?? existing.eventTypes,
    status: input.status ?? existing.status
  });

  if (!updated) throw AppError.notFound('Subscription');

  // Manually reactivating a subscription gives it a clean slate rather than
  // immediately re-tripping the breaker from failures that happened before
  // it was paused — a human deciding to resume it is itself a signal that
  // whatever was wrong is believed to be fixed.
  if (input.status === 'active' && existing.status !== 'active') {
    applyCircuitUpdate(id, recordSuccess());
    return getSubscriptionOrThrow(id);
  }

  return updated;
}

export function removeSubscription(id: string): void {
  const deleted = deleteSubscription(id);
  if (!deleted) throw AppError.notFound('Subscription');
}
