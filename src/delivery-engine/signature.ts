import { createHmac, timingSafeEqual } from 'node:crypto';

const DEFAULT_TOLERANCE_MS = 5 * 60 * 1000;

/**
 * Produces a signed header value in the same shape Stripe and GitHub use:
 * a timestamp plus an HMAC-SHA256 of `${timestamp}.${payload}`, rather than
 * signing the payload alone. Binding the timestamp into the signature is
 * what makes replay-window verification possible on the receiving end —
 * signing the raw payload alone would let an attacker replay a captured
 * request indefinitely.
 */
export function signPayload(rawPayload: string, secret: string, timestamp = Date.now()): string {
  const signedContent = `${timestamp}.${rawPayload}`;
  const digest = createHmac('sha256', secret).update(signedContent).digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

export interface VerifyResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verifies a signed header against the raw payload and secret. Used by the
 * built-in mock receiver to demonstrate the receiving side of the same
 * handshake a real subscriber endpoint would implement.
 */
export function verifySignature(
  rawPayload: string,
  header: string | undefined,
  secret: string,
  toleranceMs = DEFAULT_TOLERANCE_MS
): VerifyResult {
  if (!header) return { valid: false, reason: 'Missing signature header.' };

  const parts = Object.fromEntries(
    header.split(',').map((part) => part.split('=') as [string, string])
  );
  const timestamp = Number(parts.t);
  const signature = parts.v1;

  if (!timestamp || !signature) return { valid: false, reason: 'Malformed signature header.' };
  if (Math.abs(Date.now() - timestamp) > toleranceMs) {
    return { valid: false, reason: 'Signature timestamp outside tolerance window (possible replay).' };
  }

  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawPayload}`).digest('hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  const actualBuffer = Buffer.from(signature, 'hex');

  const matches =
    expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer);

  return matches ? { valid: true } : { valid: false, reason: 'Signature mismatch.' };
}
