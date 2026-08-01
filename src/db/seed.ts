import { db } from './index.js';
import { config } from '../config/env.js';
import { countSubscriptions, createSubscription } from '../modules/subscriptions/subscriptions.repository.js';

/**
 * Creates one demo subscription pointed at the built-in mock receiver (with
 * a deliberately non-zero failRate so retries and the circuit breaker are
 * visible without any manual setup) the first time the server starts with
 * an empty database. This is what makes the whole project runnable with
 * nothing but `npm install && npm run dev` — there's something to see and
 * interact with immediately.
 */
export function seedDemoSubscription(): void {
  if (countSubscriptions() > 0) return;

  const baseUrl = `http://localhost:${config.port}`;

  const subscription = createSubscription({
    name: 'Demo receiver (built-in, occasionally flaky)',
    targetUrl: `${baseUrl}/mock-receiver?failRate=0.25&latencyMs=250`,
    secret: 'placeholder-until-generated',
    eventTypes: ['order.created', 'user.signup', 'invoice.paid']
  });

  // The secret is generated inside createSubscription, so only now can we
  // rewrite the URL to include it — letting the mock receiver verify this
  // subscription's signature and demonstrate the full signed round trip.
  const finalUrl = `${baseUrl}/mock-receiver?failRate=0.25&latencyMs=250&secret=${subscription.secret}`;
  db.prepare('UPDATE subscriptions SET target_url = ? WHERE id = ?').run(finalUrl, subscription.id);
}
