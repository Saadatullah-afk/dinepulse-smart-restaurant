import { esc, shortId, fmtMoney, timeAgo, fmtDateTime, orderStatusBadge } from './art.js';
import { icon } from './icons.js';

export function renderLoginGate(ctx, role) {
  const { restaurant, staffScoped } = ctx.getState();
  const roleTitles = {
    counter: 'Counter & Billing Login',
    kitchen: 'Kitchen Display Login',
    waiter: 'Waiter Desk Login',
    owner: 'Owner Dashboard Login',
  };
  const roleItems = [
    ['owner', 'owner', 'Owner'],
    ['counter', 'counter', 'Counter'],
    ['kitchen', 'chef', 'Kitchen'],
    ['waiter', 'bell', 'Waiter'],
  ];

  return `
    <div class="card login-gate-card">
      <div style="margin-bottom:10px;">
        <span class="badge badge-accent">${icon('lock', 13)} ${staffScoped && restaurant ? esc(restaurant.name) : 'Staff & Management Portal'}</span>
      </div>
      <h2 style="margin:0 0 6px;">${icon('shield', 20)} ${esc(roleTitles[role] || 'Staff Login')}</h2>
      <p style="margin:0 0 14px;color:var(--text-muted);font-size:0.86rem;">
        Sign in with your unique username and PIN or password.
      </p>

      <div class="login-role-tabs" role="tablist" aria-label="Portal View">
        ${roleItems.map(([rKey, ico, lbl]) => `
          <button type="button" class="login-role-btn ${role === rKey ? 'active' : ''}" data-login-role-tab="${rKey}">
            ${icon(ico, 14)} ${lbl}
          </button>
        `).join('')}
      </div>

      <form id="staff-login-form" autocomplete="on" style="text-align:left;">
        <div class="form-group">
          <label class="form-label" for="staff-username-input">Username</label>
          <input id="staff-username-input" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" class="form-control" required />
        </div>

        <div class="form-group">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <label class="form-label" for="staff-pin-input" style="margin:0;">PIN / Password</label>
            <button type="button" class="link-btn" id="toggle-pin-pad">Use PIN Keypad</button>
          </div>
          <input id="staff-pin-input" name="password" type="password" autocomplete="current-password" maxlength="64" class="form-control" required />
        </div>

        <div class="pin-pad-grid hidden" id="login-pin-pad" style="margin:10px auto 14px;">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => `<button type="button" class="btn btn-secondary pin-key" data-pin-key="${k}">${k}</button>`).join('')}
          <button type="button" class="btn btn-secondary pin-key" id="pin-clear">Clear</button>
          <button type="button" class="btn btn-secondary pin-key" data-pin-key="0">0</button>
          <button type="button" class="btn btn-secondary pin-key" id="pin-back" aria-label="Backspace">${icon('backspace', 18)}</button>
        </div>

        <button type="submit" id="staff-login-btn" class="btn btn-primary btn-lg" style="width:100%;margin-top:6px;">
          ${icon('key', 16)} Sign In
        </button>
      </form>
      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);font-size:0.86rem;color:var(--text-muted);">
        New restaurant?
        <button type="button" class="link-btn" id="login-go-register" style="margin-left:4px;font-size:0.86rem;">
          Register your restaurant
        </button>
      </div>
      <p style="margin:10px 0 0;color:var(--text-muted);font-size:0.76rem;">
        Account locks for 5 minutes after 5 failed attempts.
      </p>
    </div>
  `;
}

function renderCounterReport(ctx) {
  const { restaurant } = ctx.getState();
  const report = ctx.getCounterReport ? ctx.getCounterReport() : null;
  const selDate = ctx.getCounterReportDate ? ctx.getCounterReportDate() : new Date().toISOString().slice(0, 10);

  if (!report) {
    return `<div class="card" style="text-align:center;padding:30px;"><div class="spinner" style="margin:0 auto 10px;"></div><p style="margin:0;color:var(--text-muted);">Loading shift report...</p></div>`;
  }

  const s = report.summary;
  const pb = report.paymentBreakdown;

  return `
    <div class="card" style="margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
        <div>
          <h2 style="margin:0;font-size:1.2rem;">${icon('receipt', 18)} Counter Shift Report - ${esc(report.date)}</h2>
          <small style="color:var(--text-muted);">Partial operational report for ${esc(restaurant.name)} (generated ${esc(fmtDateTime(report.generatedAt))})</small>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input type="date" id="counter-report-date" class="form-control" style="width:auto;padding:6px 10px;" value="${esc(selDate)}" />
          <a class="btn btn-secondary btn-sm" style="text-decoration:none;" href="/api/restaurants/${encodeURIComponent(restaurant.id)}/counter/report.csv?date=${encodeURIComponent(report.date)}" download="${esc(restaurant.slug)}-counter-report-${esc(report.date)}.csv">${icon('download', 14)} CSV</a>
          <button type="button" class="btn btn-primary btn-sm" id="counter-print-report">${icon('printer', 14)} Print</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.78rem;font-weight:700;">Orders Received</span>
          <div class="kpi-val">${s.totalOrders}</div>
          <small style="color:var(--text-muted);">${s.statusCounts.pending_approval} pending - ${s.statusCounts.completed} served - ${s.statusCounts.rejected} declined</small>
        </div>
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.78rem;font-weight:700;">Total Collected</span>
          <div class="kpi-val" style="color:var(--green);">${fmtMoney(restaurant.currency, s.totalCollected)}</div>
          <small style="color:var(--text-muted);">${s.paidBillsCount} paid bills - ${s.openBillsCount} open</small>
        </div>
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.78rem;font-weight:700;">Discounts Given</span>
          <div class="kpi-val">${fmtMoney(restaurant.currency, s.totalDiscount)}</div>
          <small style="color:var(--text-muted);">VAT + Svc: ${fmtMoney(restaurant.currency, s.totalVat + s.totalService)}</small>
        </div>
      </div>

      <div class="pay-breakdown-grid" style="margin-bottom:16px;">
        ${[['bkash', 'bKash', 'wallet'], ['nagad', 'Nagad', 'wallet'], ['card', 'Card', 'card'], ['cash', 'Cash', 'banknote']].map(([k, lbl, ico]) => `
          <div class="pay-breakdown-item">
            <span style="color:var(--text-muted);font-size:0.8rem;font-weight:700;">${icon(ico, 14)} ${lbl}</span>
            <strong style="font-size:1.1rem;">${fmtMoney(restaurant.currency, pb[k]?.total || 0)}</strong>
            <small style="color:var(--text-muted);">${pb[k]?.count || 0} bills</small>
          </div>
        `).join('')}
      </div>

      <h3 style="margin:0 0 8px;font-size:1rem;">Timestamped Order Handling Log (${report.orders.length})</h3>
      ${report.orders.length === 0 ? `<p style="color:var(--text-muted);margin:0 0 16px;">No orders recorded on ${esc(report.date)}.</p>` : `
        <div style="overflow-x:auto;margin-bottom:16px;">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Received Date &amp; Time</th>
                <th>Table</th>
                <th>Status</th>
                <th>How Handled</th>
                <th>Items</th>
                <th>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${report.orders.map((o) => `
                <tr>
                  <td><strong>#${esc(shortId(o.id))}</strong></td>
                  <td>${esc(fmtDateTime(o.createdAt))}</td>
                  <td>T${o.tableNumber}</td>
                  <td>${orderStatusBadge(o.status)}</td>
                  <td style="white-space:normal;min-width:180px;">
                    ${o.handledByName
                      ? `${esc(o.handledByName)} (${esc(o.handledByRole)}) - ${esc(fmtDateTime(o.handledAt || o.updatedAt))}`
                      : `<span style="color:var(--text-muted);">Awaiting action</span>`}
                    ${o.rejectionReason ? `<div style="color:var(--red);font-size:0.78rem;">Reason: ${esc(o.rejectionReason)}</div>` : ''}
                  </td>
                  <td style="white-space:normal;min-width:170px;">${o.items.map((i) => `${i.quantity}x ${esc(i.itemName)}`).join(', ')}</td>
                  <td><strong>${fmtMoney(restaurant.currency, o.subtotal)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}

      <h3 style="margin:0 0 8px;font-size:1rem;">Paid Receipts (${report.paidBills.length})</h3>
      ${report.paidBills.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No paid receipts on ${esc(report.date)}.</p>` : `
        <div style="overflow-x:auto;">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Paid Date &amp; Time</th>
                <th>Table</th>
                <th>Method</th>
                <th>Discount</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              ${report.paidBills.map((b) => `
                <tr>
                  <td><strong>${esc(b.receiptNumber || shortId(b.id))}</strong></td>
                  <td>${esc(fmtDateTime(b.paidAt))}</td>
                  <td>T${b.tableNumber}</td>
                  <td>${esc((b.paymentMethod || '').toUpperCase())}</td>
                  <td>${b.discountAmount > 0 ? `-${fmtMoney(restaurant.currency, b.discountAmount)}` : '-'}</td>
                  <td><strong>${fmtMoney(restaurant.currency, b.totalAmount)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

export function renderCounter(ctx) {
  const { restaurant, staffDash } = ctx.getState();
  const counterTab = ctx.getCounterTab ? ctx.getCounterTab() : 'live';
  if (!staffDash) return `<div class="loading-state"><div class="spinner"></div><p>Loading counter terminal...</p></div>`;

  // Oldest first (FIFO) for counter approval
  const pendingOrders = staffDash.orders.filter((o) => o.status === 'pending_approval').slice().reverse();
  const activeBills = staffDash.bills.filter((b) => b.status !== 'paid');
  const paidBills = staffDash.bills.filter((b) => b.status === 'paid').slice(0, 6);
  const tablesWithTab = staffDash.tables.filter(
    (t) => t.unbilledSubtotal > 0 && !activeBills.some((b) => b.tableNumber === t.tableNumber)
  );

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:16px;">
      <div>
        <h1 style="margin:0;font-size:1.45rem;">${icon('counter', 22)} Counter &amp; Billing Terminal</h1>
        <p style="margin:2px 0 0;color:var(--text-muted);font-size:0.86rem;">Oldest incoming orders shown first. Every order records exact date, time, and handling details.</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <span class="badge badge-amber">${pendingOrders.length} Pending</span>
        <span class="badge badge-blue">${activeBills.length} Open Bills</span>
        <button type="button" class="btn btn-sm ${counterTab === 'live' ? 'btn-primary' : 'btn-secondary'}" data-counter-tab="live">Live Desk</button>
        <button type="button" class="btn btn-sm ${counterTab === 'report' ? 'btn-primary' : 'btn-secondary'}" data-counter-tab="report">${icon('receipt', 14)} Shift Report</button>
      </div>
    </div>

    ${counterTab === 'report' ? renderCounterReport(ctx) : `
    <div class="hub-grid">
      <div>
        <div class="card" style="margin-bottom:18px;">
          <h2 style="margin:0 0 12px;font-size:1.12rem;">Incoming Orders (Oldest First)</h2>
          ${pendingOrders.length === 0 ? `<p style="color:var(--text-muted);margin:0;">All incoming orders reviewed.</p>` : `
            <div style="display:grid;gap:12px;">
              ${pendingOrders.map((ord) => `
                <div style="border:2px solid var(--amber);background:rgba(217,119,6,0.12);border-radius:14px;padding:14px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                    <div>
                      <span class="badge badge-neutral">Table ${ord.tableNumber}</span>
                      <strong style="margin-left:6px;">#${esc(shortId(ord.id))} - ${esc(ord.customerName)}</strong>
                      <div style="font-size:0.78rem;color:var(--text-muted);margin-top:3px;">Received: ${esc(fmtDateTime(ord.createdAt))} (${timeAgo(ord.createdAt)})</div>
                    </div>
                    <strong style="font-size:1.05rem;">${fmtMoney(restaurant.currency, ord.subtotal)}</strong>
                  </div>
                  <ul style="margin:10px 0;padding-left:18px;font-size:0.9rem;">
                    ${ord.items.map((it) => `
                      <li>
                        <strong>${it.quantity}x ${esc(it.itemName)}</strong> (${esc(it.selectedSize)}, ${esc(it.selectedSpice)})
                        ${it.addons.length ? ` + ${esc(it.addons.map((a) => a.name).join(', '))}` : ''}
                        ${it.notes ? ` - <em>"${esc(it.notes)}"</em>` : ''}
                      </li>
                    `).join('')}
                  </ul>
                  ${ord.notes ? `<p style="margin:0 0 10px;font-size:0.84rem;">Note: <strong>${esc(ord.notes)}</strong></p>` : ''}
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button class="btn btn-success btn-sm" data-order-accept="${esc(ord.id)}">${icon('check', 14)} Accept &amp; Send to Kitchen</button>
                    <button class="btn btn-secondary btn-sm" data-print-ticket>${icon('printer', 14)} Ticket</button>
                    <button class="btn btn-danger btn-sm" data-order-reject="${esc(ord.id)}">Decline</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        <div class="card">
          <h2 style="margin:0 0 12px;font-size:1.12rem;">Order History &amp; Active Tickets</h2>
          <div style="display:grid;gap:8px;">
            ${staffDash.orders.filter((o) => o.status !== 'pending_approval').slice(0, 15).map((ord) => `
              <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;">
                <div>
                  <strong>#${esc(shortId(ord.id))} - Table ${ord.tableNumber}</strong> - ${ord.items.map((i) => `${i.quantity}x ${esc(i.itemName)}`).join(', ')}
                  <div style="font-size:0.77rem;color:var(--text-muted);margin-top:2px;">
                    Received: ${esc(fmtDateTime(ord.createdAt))}
                    ${ord.handledByName ? ` | Handled by ${esc(ord.handledByName)} (${esc(ord.handledByRole)}) on ${esc(fmtDateTime(ord.handledAt || ord.updatedAt))}` : ''}
                  </div>
                  ${ord.rejectionReason ? `<div style="font-size:0.78rem;color:var(--red);margin-top:2px;">Decline Reason: ${esc(ord.rejectionReason)}</div>` : ''}
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                  ${orderStatusBadge(ord.status)}
                  <strong>${fmtMoney(restaurant.currency, ord.subtotal)}</strong>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div>
        <div class="card" style="margin-bottom:18px;">
          <h2 style="margin:0 0 12px;font-size:1.12rem;">Bill Requests &amp; Digital Checkout</h2>
          ${activeBills.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No pending bill requests.</p>` : `
            <div style="display:grid;gap:12px;">
              ${activeBills.map((b) => `
                <div style="border:1px solid var(--border);border-radius:14px;padding:14px;background:var(--surface-alt);">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <strong>Table ${b.tableNumber} - #${esc(shortId(b.id))}</strong>
                    <span class="badge ${b.status === 'sent' ? 'badge-blue' : 'badge-amber'}">
                      ${b.status === 'sent' ? 'Sent to Customer' : 'Requested'}
                    </span>
                  </div>
                  <div style="font-size:0.86rem;margin-bottom:10px;">
                    <div class="bill-row"><span>Subtotal</span><span>${fmtMoney(restaurant.currency, b.subtotal)}</span></div>
                    <div class="bill-row"><span>VAT (${b.vatRate}%) + Service (${b.serviceChargeRate}%)</span><span>${fmtMoney(restaurant.currency, b.vatAmount + b.serviceChargeAmount)}</span></div>
                    ${b.discountAmount > 0 ? `<div class="bill-row" style="color:var(--green);"><span>Discount</span><span>-${fmtMoney(restaurant.currency, b.discountAmount)}</span></div>` : ''}
                    <div class="bill-row" style="font-weight:900;"><span>Total</span><span>${fmtMoney(restaurant.currency, b.totalAmount)}</span></div>
                  </div>
                  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
                    <input type="number" min="0" step="10" class="form-control" style="max-width:130px;padding:6px 10px;" placeholder="Discount" value="${b.discountAmount || ''}" id="disc-${esc(b.id)}" />
                    <button class="btn btn-primary btn-sm" data-send-bill="${esc(b.id)}">
                      ${b.status === 'sent' ? 'Update & Resend' : 'Send Digital Bill'}
                    </button>
                  </div>
                  <button class="btn btn-success btn-sm" style="width:100%;" data-mark-paid="${esc(b.id)}">
                    Mark Paid (Cash / Table Settled)
                  </button>
                </div>
              `).join('')}
            </div>
          `}

          ${tablesWithTab.length > 0 ? `
            <div style="margin-top:14px;border-top:1px dashed var(--border);padding-top:12px;">
              <h4 style="margin:0 0 8px;font-size:0.9rem;">Proactive Table Billing</h4>
              <div style="display:grid;gap:8px;">
                ${tablesWithTab.map((t) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:10px;">
                    <span><strong>Table ${t.tableNumber}</strong> (${fmtMoney(restaurant.currency, t.unbilledSubtotal)})</span>
                    <button class="btn btn-secondary btn-sm" data-proactive-bill="${t.tableNumber}">Send Bill</button>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>

        <div class="card">
          <h3 style="margin:0 0 10px;font-size:1.02rem;">Recent Paid Receipts</h3>
          ${paidBills.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No paid bills yet today.</p>` : `
            <div style="display:grid;gap:8px;">
              ${paidBills.map((pb) => `
                <div style="display:flex;justify-content:space-between;font-size:0.84rem;padding:6px 0;border-bottom:1px dashed var(--border);">
                  <span><strong>${esc(pb.receiptNumber)}</strong> (T${pb.tableNumber} - ${esc(pb.paymentMethod?.toUpperCase())})<br/><small style="color:var(--text-muted);">${esc(fmtDateTime(pb.paidAt))}</small></span>
                  <strong>${fmtMoney(restaurant.currency, pb.totalAmount)}</strong>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    </div>
    `}
  `;
}
