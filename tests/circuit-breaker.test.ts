import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recordFailure, recordSuccess, shouldAllowDelivery } from '../src/delivery-engine/circuit-breaker.js';

const config = { circuitBreakerThreshold: 3, circuitBreakerCooldownMs: 30_000 };

describe('circuit breaker', () => {
  it('allows delivery while the circuit is closed (active)', () => {
    const state = { status: 'active' as const, consecutiveFailures: 0, circuitOpenedAt: null };
    assert.equal(shouldAllowDelivery(state, config), true);
  });

  it('never allows delivery to a manually paused subscription', () => {
    const state = { status: 'paused' as const, consecutiveFailures: 0, circuitOpenedAt: null };
    assert.equal(shouldAllowDelivery(state, config), false);
  });

  it('stays closed below the failure threshold', () => {
    let state = { status: 'active' as const, consecutiveFailures: 0, circuitOpenedAt: null };
    state = { ...state, ...recordFailure(state, config) };
    state = { ...state, ...recordFailure(state, config) };

    assert.equal(state.status, 'active');
    assert.equal(state.consecutiveFailures, 2);
  });

  it('opens the circuit once the failure threshold is reached', () => {
    let state = { status: 'active' as const, consecutiveFailures: 0, circuitOpenedAt: null };
    for (let i = 0; i < config.circuitBreakerThreshold; i += 1) {
      state = { ...state, ...recordFailure(state, config) };
    }

    assert.equal(state.status, 'degraded');
    assert.ok(state.circuitOpenedAt);
    assert.equal(shouldAllowDelivery(state, config), false);
  });

  it('moves to half-open (allows a trial delivery) once the cooldown elapses', () => {
    const openedAt = new Date(Date.now() - config.circuitBreakerCooldownMs - 1000).toISOString();
    const state = { status: 'degraded' as const, consecutiveFailures: 5, circuitOpenedAt: openedAt };

    assert.equal(shouldAllowDelivery(state, config), true);
  });

  it('closes the circuit and resets the failure count on success', () => {
    const update = recordSuccess();
    assert.deepEqual(update, { status: 'active', consecutiveFailures: 0, circuitOpenedAt: null });
  });
});
