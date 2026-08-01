import { signPayload } from './signature.js';
import type { Event } from '../modules/events/events.types.js';
import type { Subscription } from '../modules/subscriptions/subscriptions.types.js';

export interface DeliveryAttemptResult {
  success: boolean;
  statusCode: number | null;
  error: string | null;
}

const REQUEST_TIMEOUT_MS = 8000;

/**
 * Performs one HTTP delivery attempt. Uses the platform-global `fetch`
 * (stable in Node since 18, backed by undici) and `AbortSignal.timeout()`
 * rather than a manual AbortController + setTimeout pairing — both have
 * been available long enough to just use directly instead of wrapping.
 */
export async function attemptDelivery(input: { event: Event; subscription: Subscription }): Promise<DeliveryAttemptResult> {
  const rawPayload = JSON.stringify({
    id: input.event.id,
    type: input.event.eventType,
    createdAt: input.event.createdAt,
    data: input.event.payload
  });

  const signature = signPayload(rawPayload, input.subscription.secret);

  try {
    const response = await fetch(input.subscription.targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Dispatch-Signature': signature,
        'Dispatch-Event-Type': input.event.eventType,
        'Dispatch-Event-Id': input.event.id
      },
      body: rawPayload,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    if (response.ok) {
      return { success: true, statusCode: response.status, error: null };
    }

    return {
      success: false,
      statusCode: response.status,
      error: `Subscriber responded with HTTP ${response.status}.`
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    return {
      success: false,
      statusCode: null,
      error: isTimeout ? 'Request timed out.' : (error as Error).message
    };
  }
}
