import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeBackoffMs } from '../src/delivery-engine/backoff.js';

const config = { retryBaseDelayMs: 1000, retryMaxDelayMs: 60_000 };

describe('computeBackoffMs', () => {
  it('grows roughly exponentially with attempt number', () => {
    // Jitter makes exact values non-deterministic, so assert on bounds instead.
    const attempt1 = computeBackoffMs(1, config);
    const attempt3 = computeBackoffMs(3, config);

    assert.ok(attempt1 >= 500 && attempt1 <= 1000, `attempt 1 delay out of range: ${attempt1}`);
    assert.ok(attempt3 >= 2000 && attempt3 <= 4000, `attempt 3 delay out of range: ${attempt3}`);
  });

  it('never exceeds retryMaxDelayMs even at a high attempt number', () => {
    const delay = computeBackoffMs(20, config);
    assert.ok(delay <= config.retryMaxDelayMs, `expected delay <= ${config.retryMaxDelayMs}, got ${delay}`);
  });

  it('applies jitter so repeated calls are not identical', () => {
    const samples = Array.from({ length: 20 }, () => computeBackoffMs(4, config));
    const uniqueValues = new Set(samples);
    assert.ok(uniqueValues.size > 1, 'expected jitter to produce varying delays across samples');
  });

  it('stays within the full-jitter bounds (50%-100% of the capped exponential value)', () => {
    const attemptNumber = 5;
    const exponential = config.retryBaseDelayMs * 2 ** (attemptNumber - 1);
    const capped = Math.min(exponential, config.retryMaxDelayMs);

    for (let i = 0; i < 30; i += 1) {
      const delay = computeBackoffMs(attemptNumber, config);
      assert.ok(delay >= capped * 0.5 - 1 && delay <= capped + 1, `delay ${delay} outside expected jitter range`);
    }
  });
});
