import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { signPayload, verifySignature } from '../src/delivery-engine/signature.js';

const SECRET = 'whsec_test_secret';
const PAYLOAD = JSON.stringify({ hello: 'world' });

describe('signature', () => {
  it('produces a signature that verifies successfully against the same payload and secret', () => {
    const header = signPayload(PAYLOAD, SECRET);
    const result = verifySignature(PAYLOAD, header, SECRET);
    assert.equal(result.valid, true);
  });

  it('rejects a payload that was altered after signing', () => {
    const header = signPayload(PAYLOAD, SECRET);
    const tampered = JSON.stringify({ hello: 'world', extra: 'field' });
    const result = verifySignature(tampered, header, SECRET);
    assert.equal(result.valid, false);
  });

  it('rejects a signature produced with a different secret', () => {
    const header = signPayload(PAYLOAD, SECRET);
    const result = verifySignature(PAYLOAD, header, 'whsec_wrong_secret');
    assert.equal(result.valid, false);
  });

  it('rejects a missing signature header', () => {
    const result = verifySignature(PAYLOAD, undefined, SECRET);
    assert.equal(result.valid, false);
    assert.match(result.reason ?? '', /missing/i);
  });

  it('rejects a timestamp outside the tolerance window (replay protection)', () => {
    const oldTimestamp = Date.now() - 10 * 60 * 1000; // 10 minutes ago
    const header = signPayload(PAYLOAD, SECRET, oldTimestamp);
    const result = verifySignature(PAYLOAD, header, SECRET, 5 * 60 * 1000);
    assert.equal(result.valid, false);
    assert.match(result.reason ?? '', /replay|tolerance/i);
  });
});
