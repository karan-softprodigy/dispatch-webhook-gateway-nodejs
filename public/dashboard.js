const SAMPLE_PAYLOADS = {
  'order.created': () => ({ orderId: `ord_${Math.random().toString(36).slice(2, 8)}`, total: Math.round(Math.random() * 20000) / 100 }),
  'user.signup': () => ({ userId: `usr_${Math.random().toString(36).slice(2, 8)}`, email: 'new.user@example.com' }),
  'invoice.paid': () => ({ invoiceId: `inv_${Math.random().toString(36).slice(2, 8)}`, amount: Math.round(Math.random() * 50000) / 100 }),
  'invoice.payment_failed': () => ({ invoiceId: `inv_${Math.random().toString(36).slice(2, 8)}`, reason: 'card_declined' })
};

const el = (id) => document.getElementById(id);

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) }
  });
  const body = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(body?.error?.message ?? `Request failed (${response.status})`);
  return body;
}

function timeAgo(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.round(diffMs / 1000);
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.round(diffMin / 60)}h ago`;
}

function formatCountdown(isoString) {
  const diffMs = new Date(isoString).getTime() - Date.now();
  if (diffMs <= 0) return 'due now';
  const seconds = Math.round(diffMs / 1000);
  return seconds < 60 ? `in ${seconds}s` : `in ${Math.round(seconds / 60)}m`;
}

// --- Subscriptions -----------------------------------------------------

async function loadSubscriptions() {
  const { data } = await api('/api/subscriptions');
  renderSubscriptions(data);
  el('statSubscriptions').textContent = data.filter((s) => s.status !== 'paused').length;
  return data;
}

function renderSubscriptions(subscriptions) {
  const container = el('subscriptionsList');
  if (subscriptions.length === 0) {
    container.innerHTML = '<p class="empty-row">No subscriptions yet.</p>';
    return;
  }

  container.innerHTML = subscriptions
    .map(
      (sub) => `
      <div class="subscription-row" data-id="${sub.id}">
        <div class="subscription-row-top">
          <span class="subscription-name">${escapeHtml(sub.name)}</span>
          <span class="badge badge-${sub.status}">${sub.status}</span>
        </div>
        <p class="subscription-url">${escapeHtml(sub.targetUrl)}</p>
        <div class="subscription-meta">
          ${sub.eventTypes.map((t) => `<span class="badge badge-pending">${escapeHtml(t)}</span>`).join('')}
        </div>
        <div class="subscription-meta">
          <button class="btn btn-ghost btn-sm" data-action="toggle">${sub.status === 'paused' ? 'Resume' : 'Pause'}</button>
          <button class="btn btn-danger btn-sm" data-action="delete">Delete</button>
        </div>
      </div>`
    )
    .join('');

  container.querySelectorAll('[data-action="toggle"]').forEach((btn) => {
    btn.addEventListener('click', async (event) => {
      const row = event.target.closest('.subscription-row');
      const id = row.dataset.id;
      const isPaused = event.target.textContent === 'Resume';
      await api(`/api/subscriptions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: isPaused ? 'active' : 'paused' })
      });
      loadSubscriptions();
    });
  });

  container.querySelectorAll('[data-action="delete"]').forEach((btn) => {
    btn.addEventListener('click', async (event) => {
      const row = event.target.closest('.subscription-row');
      if (!confirm('Delete this subscription? This cannot be undone.')) return;
      await api(`/api/subscriptions/${row.dataset.id}`, { method: 'DELETE' });
      loadSubscriptions();
    });
  });
}

el('newSubscriptionBtn').addEventListener('click', () => {
  el('newSubscriptionForm').classList.toggle('hidden');
});
el('cancelSubscriptionBtn').addEventListener('click', () => {
  el('newSubscriptionForm').classList.add('hidden');
});
el('newSubscriptionForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const eventTypes = String(formData.get('eventTypes'))
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  await api('/api/subscriptions', {
    method: 'POST',
    body: JSON.stringify({ name: formData.get('name'), targetUrl: formData.get('targetUrl'), eventTypes })
  });
  event.target.reset();
  el('newSubscriptionForm').classList.add('hidden');
  loadSubscriptions();
});

// --- Simulate event ------------------------------------------------------

el('simulateForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const type = el('simulateType').value;
  const feedback = el('simulateFeedback');
  feedback.textContent = 'Sending...';
  feedback.classList.remove('error');

  try {
    const result = await api('/api/events', {
      method: 'POST',
      body: JSON.stringify({ type, payload: SAMPLE_PAYLOADS[type]() })
    });
    feedback.textContent = `Sent — fanned out to ${result.data.deliveriesCreated} subscription(s).`;
    loadDeliveries();
  } catch (error) {
    feedback.textContent = error.message;
    feedback.classList.add('error');
  }
});

// --- Deliveries ------------------------------------------------------------

async function loadDeliveries() {
  const status = el('statusFilter').value;
  const query = status ? `?status=${status}&limit=50` : '?limit=50';
  const { data } = await api(`/api/deliveries${query}`);
  renderDeliveries(data);

  const pending = data.filter((d) => d.status === 'pending' || d.status === 'retrying').length;
  const deadLetter = data.filter((d) => d.status === 'dead_letter').length;
  el('statPending').textContent = pending;
  el('statDeadLetter').textContent = deadLetter;
}

async function renderDeliveries(deliveries) {
  const subscriptions = await loadSubscriptionsMap();
  const body = el('deliveriesBody');

  if (deliveries.length === 0) {
    body.innerHTML = '<tr><td colspan="7" class="empty-row">No deliveries yet — simulate an event above.</td></tr>';
    return;
  }

  body.innerHTML = deliveries
    .map((delivery) => {
      const subName = subscriptions.get(delivery.subscriptionId)?.name ?? delivery.subscriptionId;
      const lastResult = delivery.lastStatusCode
        ? `HTTP ${delivery.lastStatusCode}`
        : delivery.lastError
          ? delivery.lastError
          : '—';
      const canReplay = delivery.status === 'dead_letter' || delivery.status === 'retrying';

      return `
        <tr data-id="${delivery.id}">
          <td>${escapeHtml(subName)}</td>
          <td class="mono">${delivery.eventId}</td>
          <td><span class="badge badge-${delivery.status}">${delivery.status.replace('_', ' ')}</span></td>
          <td class="mono">${delivery.attemptCount}</td>
          <td class="mono">${escapeHtml(String(lastResult))}</td>
          <td class="mono">${delivery.status === 'retrying' ? formatCountdown(delivery.nextAttemptAt) : '—'}</td>
          <td>${canReplay ? '<button class="btn btn-ghost btn-sm" data-action="replay">Replay</button>' : ''}</td>
        </tr>`;
    })
    .join('');

  body.querySelectorAll('[data-action="replay"]').forEach((btn) => {
    btn.addEventListener('click', async (event) => {
      const row = event.target.closest('tr');
      await api(`/api/deliveries/${row.dataset.id}/replay`, { method: 'POST' });
      loadDeliveries();
    });
  });
}

async function loadSubscriptionsMap() {
  const { data } = await api('/api/subscriptions');
  return new Map(data.map((sub) => [sub.id, sub]));
}

el('statusFilter').addEventListener('change', loadDeliveries);
el('refreshDeliveriesBtn').addEventListener('click', loadDeliveries);

// --- Live event feed ------------------------------------------------------

let feedCount = 0;

function appendFeedItem(label, detail) {
  feedCount += 1;
  el('feedCount').textContent = `${feedCount} event${feedCount === 1 ? '' : 's'}`;

  const feed = el('eventFeed');
  const item = document.createElement('div');
  item.className = 'feed-item';
  item.innerHTML = `<span class="feed-item-time">${new Date().toLocaleTimeString()}</span>${escapeHtml(label)} <span style="color:var(--ink-muted)">${escapeHtml(detail)}</span>`;
  feed.appendChild(item);
  while (feed.children.length > 40) feed.removeChild(feed.firstChild);
}

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

function connectStream() {
  const source = new EventSource('/api/stream');
  const dot = el('statusDot');
  const label = el('statusLabel');

  source.onopen = () => {
    dot.className = 'status-dot connected';
    label.textContent = 'Live';
  };
  source.onerror = () => {
    dot.className = 'status-dot error';
    label.textContent = 'Reconnecting…';
  };

  source.addEventListener('event.created', (event) => {
    const data = JSON.parse(event.data);
    appendFeedItem(`event.created — ${data.eventType}`, data.id);
    el('statEvents').textContent = Number(el('statEvents').textContent || 0) + 1 || 1;
  });

  source.addEventListener('delivery.updated', (event) => {
    const data = JSON.parse(event.data);
    appendFeedItem(`delivery.updated — ${data.success ? 'success' : 'failed'}`, data.deliveryId);
    loadDeliveries();
  });
}

// --- Init -------------------------------------------------------------------

async function init() {
  const { data: events } = await api('/api/events?limit=50');
  el('statEvents').textContent = events.length;

  await loadSubscriptions();
  await loadDeliveries();
  connectStream();
}

init();
