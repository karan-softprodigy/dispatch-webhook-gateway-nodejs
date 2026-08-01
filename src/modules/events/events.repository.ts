import { db } from "../../db/index.js";
import { rowToEvent, type Event, type EventRow } from "./events.types.js";

const insertStmt = db.prepare(`
  INSERT INTO events (id, event_type, payload, idempotency_key, created_at)
  VALUES (?, ?, ?, ?, ?)
`);

const listStmt = db.prepare(
  `SELECT * FROM events ORDER BY created_at DESC LIMIT ?`,
);
const findByIdStmt = db.prepare(`SELECT * FROM events WHERE id = ?`);
const findByIdempotencyKeyStmt = db.prepare(
  `SELECT * FROM events WHERE idempotency_key = ?`,
);

export function listEvents(limit: number): Event[] {
  return (listStmt.all(limit) as unknown as EventRow[]).map(rowToEvent);
}

export function findEventById(id: string): Event | undefined {
  const row = findByIdStmt.get(id) as EventRow | undefined;
  return row ? rowToEvent(row) : undefined;
}

export function findEventByIdempotencyKey(key: string): Event | undefined {
  const row = findByIdempotencyKeyStmt.get(key) as EventRow | undefined;
  return row ? rowToEvent(row) : undefined;
}

export function createEvent(input: {
  eventType: string;
  payload: unknown;
  idempotencyKey: string | null;
}): Event {
  const id = `evt_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  insertStmt.run(
    id,
    input.eventType,
    JSON.stringify(input.payload),
    input.idempotencyKey,
    now,
  );

  return findEventById(id)!;
}
