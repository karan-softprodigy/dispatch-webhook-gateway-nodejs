export type CircuitStatus = 'active' | 'paused' | 'degraded';

export interface CircuitState {
  status: CircuitStatus;
  consecutiveFailures: number;
  circuitOpenedAt: string | null;
}

export interface CircuitBreakerConfig {
  circuitBreakerThreshold: number;
  circuitBreakerCooldownMs: number;
}

export interface CircuitUpdate {
  status: CircuitStatus;
  consecutiveFailures: number;
  circuitOpenedAt: string | null;
}

/**
 * Three states, same names as the classic circuit breaker pattern:
 *  - closed  (status: 'active')   — deliveries flow normally.
 *  - open    (status: 'degraded', still within cooldown) — deliveries are
 *            skipped without even attempting the request, so a subscriber
 *            that's down doesn't keep eating retries from every event that
 *            arrives while it's out.
 *  - half-open (status: 'degraded', cooldown elapsed) — the next delivery is
 *            allowed through as a trial; success closes the circuit again,
 *            failure re-opens it and resets the cooldown.
 * 'paused' is a separate, manually-set state (the user disabled the
 * subscription) and is never entered or exited by this module.
 */
export function shouldAllowDelivery(state: CircuitState, config: CircuitBreakerConfig): boolean {
  if (state.status === 'paused') return false;
  if (state.status === 'active') return true;

  // status === 'degraded': allow a trial delivery once the cooldown has elapsed.
  if (!state.circuitOpenedAt) return true;
  const elapsed = Date.now() - new Date(state.circuitOpenedAt).getTime();
  return elapsed >= config.circuitBreakerCooldownMs;
}

export function recordSuccess(): CircuitUpdate {
  return { status: 'active', consecutiveFailures: 0, circuitOpenedAt: null };
}

export function recordFailure(state: CircuitState, config: CircuitBreakerConfig): CircuitUpdate {
  const consecutiveFailures = state.consecutiveFailures + 1;

  if (consecutiveFailures >= config.circuitBreakerThreshold) {
    return { status: 'degraded', consecutiveFailures, circuitOpenedAt: new Date().toISOString() };
  }

  return { status: state.status, consecutiveFailures, circuitOpenedAt: state.circuitOpenedAt };
}
