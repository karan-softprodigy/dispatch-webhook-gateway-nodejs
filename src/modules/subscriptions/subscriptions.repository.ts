import { db } from "../../db/index.js";
import type { CircuitUpdate } from "../../delivery-engine/circuit-breaker.js";
import {
  rowToSubscription,
  type Subscription,
  type SubscriptionRow,
  type SubscriptionStatus,
} from "./subscriptions.types.js";

const insertStmt = db.prepare(`
  INSERT INTO subscriptions (id, name, target_url, secret, event_types, status, consecutive_failures, circuit_opened_at, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, 'active', 0, NULL, ?, ?)
`);

const listStmt = db.prepare(
  `SELECT * FROM subscriptions ORDER BY created_at DESC`,
);
const findByIdStmt = db.prepare(`SELECT * FROM subscriptions WHERE id = ?`);
const countStmt = db.prepare(`SELECT COUNT(*) AS count FROM subscriptions`);

const findActiveForEventTypeStmt = db.prepare(`
  SELECT * FROM subscriptions
  WHERE status != 'paused' AND event_types LIKE '%' || ? || '%'
`);

const updateStmt = db.prepare(`
  UPDATE subscriptions
  SET name = ?, target_url = ?, event_types = ?, status = ?, updated_at = ?
  WHERE id = ?
`);

const updateCircuitStmt = db.prepare(`
  UPDATE subscriptions
  SET status = ?, consecutive_failures = ?, circuit_opened_at = ?, updated_at = ?
  WHERE id = ?
`);

const deleteStmt = db.prepare(`DELETE FROM subscriptions WHERE id = ?`);

export function listSubscriptions(): Subscription[] {
  return (listStmt.all() as unknown as SubscriptionRow[]).map(
    rowToSubscription,
  );
}

export function countSubscriptions(): number {
  return (countStmt.get() as { count: number }).count;
}

export function findSubscriptionById(id: string): Subscription | undefined {
  const row = findByIdStmt.get(id) as SubscriptionRow | undefined;
  return row ? rowToSubscription(row) : undefined;
}

/**
 * Matches subscriptions whose stored `event_types` JSON array contains the
 * given event type. A `LIKE` filter on the raw JSON text is a deliberate
 * simplification here — it's just a substring match, not real JSON
 * containment — good enough at this project's scale, correct because event
 * type strings can't collide with JSON syntax characters, and avoids adding
 * a join table. A larger system would model this as a proper many-to-many
 * table with an index.
 */
export function findActiveSubscriptionsForEventType(
  eventType: string,
): Subscription[] {
  const candidates = findActiveForEventTypeStmt.all(
    `"${eventType}"`,
  ) as unknown as SubscriptionRow[];
  return candidates
    .map(rowToSubscription)
    .filter((sub) => sub.eventTypes.includes(eventType));
}

export function createSubscription(input: {
  name: string;
  targetUrl: string;
  secret: string;
  eventTypes: string[];
}): Subscription {
  const id = `sub_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  insertStmt.run(
    id,
    input.name,
    input.targetUrl,
    input.secret,
    JSON.stringify(input.eventTypes),
    now,
    now,
  );

  return findSubscriptionById(id)!;
}

export function updateSubscription(
  id: string,
  input: {
    name: string;
    targetUrl: string;
    eventTypes: string[];
    status: SubscriptionStatus;
  },
): Subscription | undefined {
  const now = new Date().toISOString();
  const result = updateStmt.run(
    input.name,
    input.targetUrl,
    JSON.stringify(input.eventTypes),
    input.status,
    now,
    id,
  );
  if (result.changes === 0) return undefined;
  return findSubscriptionById(id);
}

export function applyCircuitUpdate(id: string, update: CircuitUpdate): void {
  updateCircuitStmt.run(
    update.status,
    update.consecutiveFailures,
    update.circuitOpenedAt,
    new Date().toISOString(),
    id,
  );
}

export function deleteSubscription(id: string): boolean {
  const result = deleteStmt.run(id);
  return result.changes > 0;
}
