export interface Event {
  id: string;
  eventType: string;
  payload: unknown;
  idempotencyKey: string | null;
  createdAt: string;
}

export interface EventRow {
  id: string;
  event_type: string;
  payload: string;
  idempotency_key: string | null;
  created_at: string;
}

export function rowToEvent(row: EventRow): Event {
  return {
    id: row.id,
    eventType: row.event_type,
    payload: JSON.parse(row.payload),
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at
  };
}
