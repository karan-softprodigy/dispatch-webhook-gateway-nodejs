export type SubscriptionStatus = 'active' | 'paused' | 'degraded';

export interface Subscription {
  id: string;
  name: string;
  targetUrl: string;
  secret: string;
  eventTypes: string[];
  status: SubscriptionStatus;
  consecutiveFailures: number;
  circuitOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionRow {
  id: string;
  name: string;
  target_url: string;
  secret: string;
  event_types: string;
  status: SubscriptionStatus;
  consecutive_failures: number;
  circuit_opened_at: string | null;
  created_at: string;
  updated_at: string;
}

export function rowToSubscription(row: SubscriptionRow): Subscription {
  return {
    id: row.id,
    name: row.name,
    targetUrl: row.target_url,
    secret: row.secret,
    eventTypes: JSON.parse(row.event_types) as string[],
    status: row.status,
    consecutiveFailures: row.consecutive_failures,
    circuitOpenedAt: row.circuit_opened_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
