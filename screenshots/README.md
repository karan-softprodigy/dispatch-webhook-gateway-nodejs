Run `npm run dev` and open http://localhost:4000 to capture the following:

- dashboard-overview.png — full dashboard: stats row, subscriptions, live feed
- delivery-retrying.png — a delivery in the "retrying" state with a countdown
- circuit-breaker-degraded.png — a subscription badge showing "degraded"
  (create a subscription pointed at `/mock-receiver?failRate=1` and send a
  few events to trip it)
- dead-letter-replay.png — a dead-lettered delivery with the Replay button
