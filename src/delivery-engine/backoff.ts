export interface BackoffConfig {
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
}

/**
 * Full-jitter exponential backoff: delay doubles each attempt, capped at
 * `retryMaxDelayMs`, then a random factor between 50% and 100% of that value
 * is applied. The jitter matters more than it looks — without it, a burst of
 * deliveries that fail at the same moment (e.g. a subscriber's brief outage)
 * would all retry in lockstep, creating a thundering-herd spike against the
 * subscriber right as it recovers.
 */
export function computeBackoffMs(attemptNumber: number, config: BackoffConfig): number {
  const exponential = config.retryBaseDelayMs * 2 ** (attemptNumber - 1);
  const capped = Math.min(exponential, config.retryMaxDelayMs);
  const jitterFactor = 0.5 + Math.random() * 0.5;
  return Math.round(capped * jitterFactor);
}
