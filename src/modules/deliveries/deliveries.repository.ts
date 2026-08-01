import { db } from "../../db/index.js";
import {
  rowToDelivery,
  type Delivery,
  type DeliveryRow,
  type DeliveryStatus,
} from "./deliveries.types.js";

const insertStmt = db.prepare(`
  INSERT INTO deliveries (id, event_id, subscription_id, status, attempt_count, next_attempt_at, created_at, updated_at)
  VALUES (?, ?, ?, 'pending', 0, ?, ?, ?)
`);

const findByIdStmt = db.prepare(`SELECT * FROM deliveries WHERE id = ?`);
const findByEventIdStmt = db.prepare(
  `SELECT * FROM deliveries WHERE event_id = ? ORDER BY created_at ASC`,
);

const findDueStmt = db.prepare(`
  SELECT * FROM deliveries
  WHERE status IN ('pending', 'retrying') AND next_attempt_at <= ?
  ORDER BY next_attempt_at ASC
  LIMIT ?
`);

const markSuccessStmt = db.prepare(`
  UPDATE deliveries
  SET status = 'success', attempt_count = attempt_count + 1, last_attempt_at = ?, last_status_code = ?, last_error = NULL, updated_at = ?
  WHERE id = ?
`);

const markRetryingStmt = db.prepare(`
  UPDATE deliveries
  SET status = 'retrying', attempt_count = ?, next_attempt_at = ?, last_attempt_at = ?, last_status_code = ?, last_error = ?, updated_at = ?
  WHERE id = ?
`);

const markDeadLetterStmt = db.prepare(`
  UPDATE deliveries
  SET status = 'dead_letter', attempt_count = ?, last_attempt_at = ?, last_status_code = ?, last_error = ?, updated_at = ?
  WHERE id = ?
`);

const rescheduleStmt = db.prepare(`
  UPDATE deliveries SET next_attempt_at = ?, updated_at = ? WHERE id = ?
`);

const requeueStmt = db.prepare(`
  UPDATE deliveries
  SET status = 'pending', next_attempt_at = ?, updated_at = ?
  WHERE id = ?
`);

export function listDeliveries(filter: {
  status?: DeliveryStatus;
  subscriptionId?: string;
  limit: number;
}): Delivery[] {
  // Built dynamically (with positional `?` placeholders, never string-interpolated
  // values) because the WHERE clause has zero, one, or two optional filters —
  // simpler and more predictable than a single query trying to make every
  // condition a no-op when its parameter is absent.
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filter.status) {
    conditions.push("status = ?");
    params.push(filter.status);
  }
  if (filter.subscriptionId) {
    conditions.push("subscription_id = ?");
    params.push(filter.subscriptionId);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  params.push(filter.limit);

  const rows = db
    .prepare(
      `SELECT * FROM deliveries ${whereClause} ORDER BY created_at DESC LIMIT ?`,
    )
    .all(...params) as unknown as DeliveryRow[];

  return rows.map(rowToDelivery);
}

export function findDeliveryById(id: string): Delivery | undefined {
  const row = findByIdStmt.get(id) as DeliveryRow | undefined;
  return row ? rowToDelivery(row) : undefined;
}

export function findDeliveriesForEvent(eventId: string): Delivery[] {
  return (findByEventIdStmt.all(eventId) as unknown as DeliveryRow[]).map(
    rowToDelivery,
  );
}

export function findDueDeliveries(limit: number): Delivery[] {
  return (
    findDueStmt.all(new Date().toISOString(), limit) as unknown as DeliveryRow[]
  ).map(rowToDelivery);
}

export function createDelivery(input: {
  eventId: string;
  subscriptionId: string;
}): Delivery {
  const id = `del_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  insertStmt.run(id, input.eventId, input.subscriptionId, now, now, now);
  return findDeliveryById(id)!;
}

export function markDeliverySuccess(id: string, statusCode: number): void {
  const now = new Date().toISOString();
  markSuccessStmt.run(now, statusCode, now, id);
}

export function markDeliveryRetrying(
  id: string,
  attemptCount: number,
  nextAttemptAt: Date,
  statusCode: number | null,
  error: string,
): void {
  const now = new Date().toISOString();
  markRetryingStmt.run(
    attemptCount,
    nextAttemptAt.toISOString(),
    now,
    statusCode,
    error,
    now,
    id,
  );
}

export function markDeliveryDeadLetter(
  id: string,
  attemptCount: number,
  statusCode: number | null,
  error: string,
): void {
  const now = new Date().toISOString();
  markDeadLetterStmt.run(attemptCount, now, statusCode, error, now, id);
}

export function rescheduleDelivery(id: string, nextAttemptAt: Date): void {
  rescheduleStmt.run(nextAttemptAt.toISOString(), new Date().toISOString(), id);
}

/** Used by the manual "replay" action to requeue a dead-lettered or failed delivery for immediate retry. */
export function requeueDelivery(id: string): void {
  const now = new Date().toISOString();
  requeueStmt.run(now, now, id);
}
