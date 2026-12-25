import { esc, shortId, timeAgo, elapsedMins, orderStatusBadge, waiterIconAndLabel } from './art.js';
import { icon } from './icons.js';

function formatElapsedMmSs(iso) {
  const secs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function renderKitchen(ctx) {
  const { staffDash } = ctx.getState();
  if (!staffDash) return `<div class="loading-state"><div class="spinner"></div><p>Loading Kitchen Display...</p></div>`;

  const kdsOrders = staffDash.orders.filter((o) => ['accepted', 'preparing', 'ready'].includes(o.status));
  const acceptedCount = kdsOrders.filter((o) => o.status === 'accepted').length;
  const prepCount = kdsOrders.filter((o) => o.status === 'preparing').length;
  const readyCount = kdsOrders.filter((o) => o.status === 'ready').length;

  return `
    <div class="kds-board">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
        <div>
          <h1 style="margin:0;font-size:1.5rem;color:#fff;">${icon('chef', 22)} Kitchen Display System (KDS)</h1>
          <p style="margin:2px 0 0;color:#9ca3af;font-size:0.88rem;">Green &lt;5m • Amber 5–10m • Red &ge;10m</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="badge badge-blue">Queue: ${acceptedCount}</span>
          <span class="badge badge-amber">Preparing: ${prepCount}</span>
          <span class="badge badge-green">Ready: ${readyCount}</span>
        </div>
      </div>

      ${kdsOrders.length === 0 ? `
        <div style="text-align:center;padding:48px 16px;color:#9ca3af;border:1px dashed #374151;border-radius:16px;">
          <h3 style="margin:0;color:#fff;">Kitchen Queue Clear</h3>
          <p style="margin:6px 0 0;">Waiting for counter-approved orders...</p>
        </div>
      ` : `
        <div class="staff-grid">
          ${kdsOrders.map((ord) => {
            const mins = elapsedMins(ord.createdAt);
            const timerCls = ord.status === 'ready' ? 'badge-green' : mins >= 10 ? 'badge-red' : mins >= 5 ? 'badge-amber' : 'badge-green';
            const urgent = mins >= 10 && ord.status !== 'ready';
            return `
              <article class="kds-card ${urgent ? 'urgent' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:1.25rem;color:#fff;">Table ${ord.tableNumber}</strong>
                  <span class="badge ${timerCls}" data-kds-timer="${esc(ord.createdAt)}">${icon('clock', 13)} ${formatElapsedMmSs(ord.createdAt)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.84rem;color:#9ca3af;">
                  <span>#${esc(shortId(ord.id))} • ${esc(ord.customerName)}</span>
                  ${orderStatusBadge(ord.status)}
                </div>
                <div style="border-top:1px solid #353b46;border-bottom:1px solid #353b46;padding:10px 0;display:grid;gap:8px;font-size:1.02rem;">
                  ${ord.items.map((it) => `
                    <div>
                      <div style="font-weight:800;color:#fff;">${it.quantity}× ${esc(it.itemName)}</div>
                      <div style="font-size:0.84rem;color:#fbbf24;">
                        ${esc(it.selectedSize)} • ${esc(it.selectedSpice)}
                        ${it.addons.length ? ` • +${esc(it.addons.map((a) => a.name).join(', '))}` : ''}
                      </div>
                      ${it.notes ? `<div style="font-size:0.82rem;color:#fca5a5;">Note: ${esc(it.notes)}</div>` : ''}
                    </div>
                  `).join('')}
                  ${ord.notes ? `<div style="padding:6px 8px;border-radius:8px;background:#2f3540;color:#fde68a;font-size:0.84rem;">${esc(ord.notes)}</div>` : ''}
                </div>
                <div style="display:flex;gap:8px;margin-top:auto;">
                  ${ord.status === 'accepted' ? `<button class="btn btn-primary" style="width:100%;" data-kds-status="${esc(ord.id)}:preparing">Start Preparing</button>` : ''}
                  ${ord.status === 'preparing' ? `<button class="btn btn-success" style="width:100%;" data-kds-status="${esc(ord.id)}:ready">Mark Ready</button>` : ''}
                  ${ord.status === 'ready' ? `<button class="btn btn-secondary" style="width:100%;" data-kds-status="${esc(ord.id)}:completed">Mark Served</button>` : ''}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;
}

export function renderWaiter(ctx) {
  const { staffDash } = ctx.getState();
  if (!staffDash) return `<div class="loading-state"><div class="spinner"></div><p>Loading Waiter Desk...</p></div>`;

  const activeReqs = staffDash.waiterRequests.filter((r) => r.status !== 'resolved');
  const resolvedReqs = staffDash.waiterRequests.filter((r) => r.status === 'resolved').slice(0, 8);
  const readyOrders = staffDash.orders.filter((o) => o.status === 'ready');

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:18px;">
      <div>
        <h1 style="margin:0;font-size:1.45rem;">${icon('bell', 22)} Smart Waiter Assistance Desk</h1>
        <p style="margin:2px 0 0;color:var(--text-muted);font-size:0.86rem;">Respond to table calls and serve dishes marked Ready by kitchen.</p>
      </div>
      <div style="display:flex;gap:8px;">
        <span class="badge badge-amber">${activeReqs.length} Active Calls</span>
        <span class="badge badge-green">${readyOrders.length} Ready Dishes</span>
      </div>
    </div>

    ${readyOrders.length > 0 ? `
      <div class="card" style="margin-bottom:18px;border:2px solid var(--green);background:rgba(22,163,74,0.12);">
        <h3 style="margin:0 0 10px;color:var(--green);">Ready to Serve from Kitchen</h3>
        <div style="display:grid;gap:8px;">
          ${readyOrders.map((ord) => `
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:var(--surface);padding:10px 12px;border-radius:12px;border:1px solid var(--border);">
              <div><strong>Table ${ord.tableNumber}</strong> — ${ord.items.map((i) => `${i.quantity}× ${esc(i.itemName)}`).join(', ')}</div>
              <button class="btn btn-success btn-sm" data-waiter-serve="${esc(ord.id)}">Delivered</button>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="hub-grid">
      <div class="card">
        <h2 style="margin:0 0 12px;font-size:1.12rem;">Live Table Requests</h2>
        ${activeReqs.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No pending waiter requests right now.</p>` : `
          <div style="display:grid;gap:12px;">
            ${activeReqs.map((r) => {
              const [, label] = waiterIconAndLabel(r.requestType);
              const mins = elapsedMins(r.createdAt);
              return `
                <div style="padding:14px;border-radius:14px;border:2px solid ${r.status === 'pending' ? 'var(--amber)' : 'var(--blue)'};background:${r.status === 'pending' ? 'rgba(217,119,6,0.12)' : 'rgba(37,99,235,0.12)'};">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <div>
                      <span class="badge badge-neutral">Table ${r.tableNumber}</span>
                      <strong style="margin-left:6px;">${esc(label)}</strong>
                    </div>
                    <small style="color:var(--text-muted);">${mins}m waiting (${timeAgo(r.createdAt)})</small>
                  </div>
                  ${r.message ? `<p style="margin:8px 0 0;font-size:0.9rem;">"${esc(r.message)}"</p>` : ''}
                  ${r.assignedEmployeeName ? `<div style="margin-top:6px;font-size:0.82rem;color:var(--blue);font-weight:700;">Assigned: ${esc(r.assignedEmployeeName)}</div>` : ''}
                  <div style="display:flex;gap:8px;margin-top:10px;">
                    ${r.status === 'pending' ? `<button class="btn btn-primary btn-sm" data-wreq-action="${esc(r.id)}:accepted">Accept</button>` : ''}
                    <button class="btn btn-success btn-sm" data-wreq-action="${esc(r.id)}:resolved">Done</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>

      <div class="card">
        <h3 style="margin:0 0 10px;">Recently Resolved</h3>
        ${resolvedReqs.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No resolved calls yet.</p>` : `
          <div style="display:grid;gap:8px;">
            ${resolvedReqs.map((r) => {
              const [, label] = waiterIconAndLabel(r.requestType);
              return `
                <div style="display:flex;justify-content:space-between;font-size:0.84rem;padding:8px 0;border-bottom:1px dashed var(--border);">
                  <span><strong>Table ${r.tableNumber}</strong> • ${esc(label)}</span>
                  <span style="color:var(--text-muted);">${esc(r.assignedEmployeeName)} • ${timeAgo(r.updatedAt)}</span>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    </div>
  `;
}
