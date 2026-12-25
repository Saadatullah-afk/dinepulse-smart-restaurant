import { esc, shortId, fmtMoney, timeAgo, fmtDateTime, dishPhotoUrl, orderStatusBadge, waiterIconAndLabel, MENU_SEGMENTS, orderMenuCategories } from './art.js';
import { icon, starIcon } from './icons.js';

export function renderOwner(ctx) {
  const { getState, getOwnerSubTab, getOwnerMenuCat, getOwnerOrderFilter, getOwnerWaiterFilter } = ctx;
  const { restaurant, ownerData } = getState();
  const ownerSubTab = getOwnerSubTab();
  const ownerMenuCat = getOwnerMenuCat ? getOwnerMenuCat() : 'All';
  const ownerOrderFilter = getOwnerOrderFilter ? getOwnerOrderFilter() : 'all';
  const ownerWaiterFilter = getOwnerWaiterFilter ? getOwnerWaiterFilter() : 'all';
  if (!ownerData) return `<div class="loading-state"><div class="spinner"></div><p>Loading Owner Dashboard...</p></div>`;

  const m = ownerData.metrics;
  const pb = ownerData.paymentBreakdown || { bkash: { count: 0, total: 0 }, nagad: { count: 0, total: 0 }, card: { count: 0, total: 0 }, cash: { count: 0, total: 0 } };
  const recentOrders = ownerData.recentOrders || [];
  const waiterReqs = ownerData.waiterRequests || [];
  const recentBills = ownerData.recentBills || [];
  const maxItemQty = Math.max(1, ...(ownerData.topItems || []).map((t) => t.qty));

  const menuCatCounts = { All: ownerData.menu.length };
  for (const item of ownerData.menu) menuCatCounts[item.category] = (menuCatCounts[item.category] || 0) + 1;
  const distinctOwnerCats = orderMenuCategories([...new Set(ownerData.menu.map((x) => x.category))]);

  const filteredOwnerOrders = ownerOrderFilter === 'all'
    ? recentOrders
    : recentOrders.filter((o) => o.status === ownerOrderFilter);
  const filteredWaiterReqs = ownerWaiterFilter === 'all'
    ? waiterReqs
    : ownerWaiterFilter === 'active'
    ? waiterReqs.filter((w) => w.status !== 'resolved')
    : waiterReqs.filter((w) => w.status === 'resolved');

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:16px;">
      <div>
        <h1 style="margin:0;font-size:1.45rem;">${icon('owner', 22)} Owner Dashboard - ${esc(restaurant.name)}</h1>
        <p style="margin:2px 0 0;color:var(--text-muted);font-size:0.86rem;">Track every live order, table, waiter call, bill, menu segment, staff member, and report.</p>
      </div>
      <a class="btn btn-secondary btn-sm" style="text-decoration:none;" href="/api/restaurants/${encodeURIComponent(restaurant.id)}/owner/export.csv" download="${esc(restaurant.slug)}-sales.csv">
        ${icon('download', 15)} Export Sales CSV
      </a>
    </div>

    <div class="customer-tabs">
      <button class="tab-btn ${ownerSubTab === 'analytics' ? 'active' : ''}" data-owner-tab="analytics">Sales &amp; Overview</button>
      <button class="tab-btn ${ownerSubTab === 'tracking' ? 'active' : ''}" data-owner-tab="tracking">Live Tracking (${m.activeOrdersCount + m.activeWaiterRequestsCount})</button>
      <button class="tab-btn ${ownerSubTab === 'menu' ? 'active' : ''}" data-owner-tab="menu">Menu (${ownerData.menu.length})</button>
      <button class="tab-btn ${ownerSubTab === 'tables' ? 'active' : ''}" data-owner-tab="tables">Tables &amp; QR (${ownerData.tables.length})</button>
      <button class="tab-btn ${ownerSubTab === 'employees' ? 'active' : ''}" data-owner-tab="employees">Employees (${ownerData.employees.length})</button>
      <button class="tab-btn ${ownerSubTab === 'settings' ? 'active' : ''}" data-owner-tab="settings">Settings</button>
    </div>

    ${ownerSubTab === 'analytics' ? `
      <div class="kpi-grid">
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.82rem;font-weight:700;">Total Paid Revenue</span>
          <div class="kpi-val" style="color:var(--green);">${fmtMoney(restaurant.currency, m.totalRevenue)}</div>
          <small style="color:var(--text-muted);">${m.paidBillsCount} settled bills</small>
        </div>
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.82rem;font-weight:700;">Average Order Value</span>
          <div class="kpi-val">${fmtMoney(restaurant.currency, m.avgOrderValue || 0)}</div>
          <small style="color:var(--text-muted);">${m.totalOrdersCount} valid orders</small>
        </div>
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.82rem;font-weight:700;">Active Operations</span>
          <div class="kpi-val" style="color:var(--accent-dark);">${m.activeOrdersCount}</div>
          <small style="color:var(--text-muted);">${m.pendingApprovalCount || 0} pending - ${m.preparingCount || 0} cooking - ${m.readyCount || 0} ready</small>
        </div>
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.82rem;font-weight:700;">Waiter Calls</span>
          <div class="kpi-val">${m.activeWaiterRequestsCount || 0}</div>
          <small style="color:var(--text-muted);">${m.resolvedWaiterRequestsCount || 0} resolved</small>
        </div>
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.82rem;font-weight:700;">Customer Rating</span>
          <div class="kpi-val">${m.feedbackCount ? `${m.avgRating} ${starIcon(true, 18)}` : '-'}</div>
          <small style="color:var(--text-muted);">${m.feedbackCount} reviews</small>
        </div>
        <div class="kpi-card">
          <span style="color:var(--text-muted);font-size:0.82rem;font-weight:700;">Active Tables</span>
          <div class="kpi-val">${ownerData.tables.filter((t) => t.status !== 'available').length} / ${ownerData.tables.length}</div>
          <small style="color:var(--text-muted);">${m.openBillsCount || 0} open bills</small>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <h3 style="margin:0 0 12px;">Revenue by Payment Method</h3>
        <div class="pay-breakdown-grid">
          ${[['bkash', 'bKash', 'wallet'], ['nagad', 'Nagad', 'wallet'], ['card', 'Card', 'card'], ['cash', 'Cash', 'banknote']].map(([key, label, ico]) => `
            <div class="pay-breakdown-item">
              <span style="color:var(--text-muted);font-size:0.82rem;font-weight:700;">${icon(ico, 14)} ${label}</span>
              <strong style="font-size:1.15rem;">${fmtMoney(restaurant.currency, pb[key]?.total || 0)}</strong>
              <small style="color:var(--text-muted);">${pb[key]?.count || 0} payments</small>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="hub-grid">
        <div class="card">
          <h3 style="margin:0 0 12px;">Top Selling Dishes</h3>
          ${ownerData.topItems.length === 0 ? `<p style="color:var(--text-muted);">No dish sales recorded yet.</p>` : `
            <div style="display:grid;gap:12px;">
              ${ownerData.topItems.map((it) => `
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:0.88rem;margin-bottom:4px;">
                    <strong>${esc(it.itemName)}</strong>
                    <span>${it.qty} sold - ${fmtMoney(restaurant.currency, it.sales)}</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((it.qty / maxItemQty) * 100)}%;"></div></div>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        <div class="card">
          <h3 style="margin:0 0 12px;">Recent Customer Feedback</h3>
          ${ownerData.feedbackList.length === 0 ? `<p style="color:var(--text-muted);">No customer reviews yet.</p>` : `
            <div style="display:grid;gap:10px;">
              ${ownerData.feedbackList.map((fb) => `
                <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;">
                  <div style="display:flex;justify-content:space-between;font-size:0.84rem;">
                    <strong>Table ${fb.tableNumber} - <span style="color:#f59e0b;">${Array.from({ length: 5 }, (_, i) => starIcon(i < fb.rating, 14)).join('')}</span></strong>
                    <span style="color:var(--text-muted);">${timeAgo(fb.createdAt)}</span>
                  </div>
                  ${fb.comment ? `<p style="margin:4px 0 0;font-size:0.88rem;">"${esc(fb.comment)}"</p>` : ''}
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    ` : ''}

    ${ownerSubTab === 'tracking' ? `
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <h3 style="margin:0;">Live Floor &amp; Table Status</h3>
          <small style="color:var(--text-muted);">Read-only real-time monitor (Counter, Kitchen, and Waiter operate from their own logins).</small>
        </div>
        <div class="tables-track-grid">
          ${ownerData.tables.map((t) => {
            const cls = t.status === 'available' ? 'badge-green' : t.status === 'bill_sent' ? 'badge-blue' : 'badge-amber';
            return `
              <div class="table-track-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>Table ${t.tableNumber}</strong>
                  <span class="badge ${cls}">${esc(t.status.replace('_', ' '))}</span>
                </div>
                <small style="color:var(--text-muted);">${esc(t.label)} - ${t.capacity} seats</small>
                <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-top:4px;">
                  <span>${t.activeOrdersCount || 0} active orders</span>
                  <strong>${fmtMoney(restaurant.currency, t.unbilledSubtotal || 0)}</strong>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="hub-grid" style="margin-bottom:16px;">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
            <h3 style="margin:0;">All Orders (${filteredOwnerOrders.length})</h3>
            <div class="cat-pills">
              ${[['all', 'All'], ['pending_approval', 'Pending'], ['accepted', 'Approved'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['completed', 'Served'], ['rejected', 'Declined']].map(([k, lbl]) => `
                <button type="button" class="cat-pill ${ownerOrderFilter === k ? 'active' : ''}" style="padding:4px 10px;font-size:0.75rem;" data-owner-order-filter="${k}">${lbl}</button>
              `).join('')}
            </div>
          </div>
          ${filteredOwnerOrders.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No orders in this filter.</p>` : `
            <div style="display:grid;gap:10px;max-height:460px;overflow-y:auto;">
              ${filteredOwnerOrders.map((ord) => `
                <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-alt);">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
                    <div>
                      <strong>#${esc(shortId(ord.id))} - Table ${ord.tableNumber}</strong>
                      <small style="color:var(--text-muted);margin-left:6px;">${esc(ord.customerName)} - ${timeAgo(ord.createdAt)}</small>
                      <div style="font-size:0.76rem;color:var(--text-muted);margin-top:2px;">
                        Received: ${esc(fmtDateTime(ord.createdAt))}
                        ${ord.handledByName ? ` | Handled by ${esc(ord.handledByName)} (${esc(ord.handledByRole)}) on ${esc(fmtDateTime(ord.handledAt || ord.updatedAt))}` : ''}
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;">
                      ${orderStatusBadge(ord.status)}
                      <strong>${fmtMoney(restaurant.currency, ord.subtotal)}</strong>
                    </div>
                  </div>
                  <div style="font-size:0.82rem;margin-top:6px;color:var(--text-muted);">
                    ${ord.items.map((it) => `${it.quantity}x ${esc(it.itemName)} (${esc(it.selectedSize)}${it.notes ? `, ${esc(it.notes)}` : ''})`).join(' | ')}
                  </div>
                  ${ord.rejectionReason ? `<div style="font-size:0.78rem;color:var(--red);margin-top:4px;">Reason: ${esc(ord.rejectionReason)}</div>` : ''}
                </div>
              `).join('')}
            </div>
          `}
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
            <h3 style="margin:0;">Waiter Service Requests (${filteredWaiterReqs.length})</h3>
            <div class="cat-pills">
              ${[['all', 'All'], ['active', 'Active'], ['resolved', 'Resolved']].map(([k, lbl]) => `
                <button type="button" class="cat-pill ${ownerWaiterFilter === k ? 'active' : ''}" style="padding:4px 10px;font-size:0.75rem;" data-owner-waiter-filter="${k}">${lbl}</button>
              `).join('')}
            </div>
          </div>
          ${filteredWaiterReqs.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No waiter requests in this filter.</p>` : `
            <div style="display:grid;gap:8px;max-height:460px;overflow-y:auto;">
              ${filteredWaiterReqs.map((w) => {
                const [, label] = waiterIconAndLabel(w.requestType);
                const badgeCls = w.status === 'resolved' ? 'badge-green' : w.status === 'accepted' ? 'badge-blue' : 'badge-amber';
                return `
                  <div style="padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-alt);">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                      <strong>Table ${w.tableNumber} - ${esc(label)}</strong>
                      <span class="badge ${badgeCls}">${esc(w.status)}</span>
                    </div>
                    ${w.message ? `<div style="font-size:0.84rem;margin-top:4px;">"${esc(w.message)}"</div>` : ''}
                    <small style="color:var(--text-muted);display:block;margin-top:4px;">
                      ${w.assignedEmployeeName ? `Handled by ${esc(w.assignedEmployeeName)} - ` : 'Unassigned - '}${timeAgo(w.createdAt)}
                    </small>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 12px;">Bills &amp; Payments Ledger (${recentBills.length})</h3>
        ${recentBills.length === 0 ? `<p style="color:var(--text-muted);margin:0;">No bills recorded yet.</p>` : `
          <div style="overflow-x:auto;">
            <table class="ledger-table">
              <thead>
                <tr>
                  <th>Bill / Receipt</th>
                  <th>Table</th>
                  <th>Status</th>
                  <th>Subtotal</th>
                  <th>VAT + Svc</th>
                  <th>Discount</th>
                  <th>Total</th>
                  <th>Method</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                ${recentBills.map((b) => `
                  <tr>
                    <td><strong>${esc(b.receiptNumber || `#${shortId(b.id)}`)}</strong></td>
                    <td>T${b.tableNumber}</td>
                    <td><span class="badge ${b.status === 'paid' ? 'badge-green' : b.status === 'sent' ? 'badge-blue' : 'badge-amber'}">${esc(b.status)}</span></td>
                    <td>${fmtMoney(restaurant.currency, b.subtotal)}</td>
                    <td>${fmtMoney(restaurant.currency, b.vatAmount + b.serviceChargeAmount)}</td>
                    <td>${b.discountAmount > 0 ? `-${fmtMoney(restaurant.currency, b.discountAmount)}` : '-'}</td>
                    <td><strong>${fmtMoney(restaurant.currency, b.totalAmount)}</strong></td>
                    <td>${b.paymentMethod ? esc(b.paymentMethod.toUpperCase()) : '-'}</td>
                    <td>${esc(fmtDateTime(b.paidAt || b.sentAt || b.createdAt))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    ` : ''}

    ${ownerSubTab === 'menu' ? `
      <div class="card" style="margin-bottom:16px;background:var(--surface-alt);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <div>
            <strong style="font-size:0.98rem;">Customer Quick Search Filters</strong>
            <div style="font-size:0.78rem;color:var(--text-muted);">Add or remove filter buttons shown next to the customer search bar. Assign them to items in Add / Edit Dish.</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
          ${(Array.isArray(restaurant.quickFilters) ? restaurant.quickFilters : ['Vegetarian', 'Spicy']).map((f) => `
            <span class="badge badge-accent qf-chip">
              ${esc(f)}
              <button type="button" class="qf-remove-btn" data-menu-qf-remove="${esc(f)}" aria-label="Remove ${esc(f)}">${icon('x', 12)}</button>
            </span>
          `).join('')}
          ${Array.isArray(restaurant.quickFilters) && restaurant.quickFilters.length === 0 ? `<small style="color:var(--text-muted);">No quick filters added yet.</small>` : ''}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="text" id="owner-menu-qf-input" class="form-control" style="flex:1;min-width:180px;max-width:320px;" maxlength="32" />
          <button type="button" class="btn btn-secondary btn-sm" id="owner-menu-qf-add">+ Add Filter</button>
        </div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <h3 style="margin:0;">Menu Catalog &amp; Segments</h3>
          <button id="owner-add-dish" class="btn btn-primary btn-sm">+ Add New Dish</button>
        </div>
        <div class="cat-pills" style="margin-bottom:14px;">
          <button type="button" class="cat-pill ${ownerMenuCat === 'All' ? 'active' : ''}" data-owner-menu-cat="All">All (${menuCatCounts.All})</button>
          ${distinctOwnerCats.map((cat) => `
            <button type="button" class="cat-pill ${ownerMenuCat === cat ? 'active' : ''}" data-owner-menu-cat="${esc(cat)}">${esc(cat)} (${menuCatCounts[cat] || 0})</button>
          `).join('')}
        </div>
        ${(() => {
          const list = ownerMenuCat === 'All'
            ? ownerData.menu
            : ownerData.menu.filter((x) => x.category === ownerMenuCat);
          if (list.length === 0) return `<p style="color:var(--text-muted);margin:0;">No dishes in this segment yet.</p>`;
          const renderRow = (item) => `
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:12px;border:1px solid var(--border);border-radius:12px;">
              <div style="display:flex;align-items:center;gap:12px;">
                <img src="${esc(dishPhotoUrl(item))}" alt="${esc(item.name)}" style="width:56px;height:44px;object-fit:cover;border-radius:8px;border:1px solid var(--border);" />
                <div>
                  <strong>${esc(item.name)}</strong>
                  <span class="badge badge-neutral" style="margin-left:6px;">${esc(item.category)}</span>
                  <span class="badge ${item.available ? 'badge-green' : 'badge-red'}" style="margin-left:4px;">${item.available ? 'In Stock' : 'Sold Out'}</span>
                  <div style="font-size:0.82rem;color:var(--text-muted);margin-top:2px;">${fmtMoney(restaurant.currency, item.price)} - ${item.prepTimeMins}m</div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-secondary btn-sm" data-toggle-avail="${esc(item.id)}">${item.available ? 'Mark Sold Out' : 'Mark Available'}</button>
                <button class="btn btn-secondary btn-sm" data-edit-dish="${esc(item.id)}">Edit</button>
                <button class="btn btn-danger btn-sm" data-del-dish="${esc(item.id)}">Delete</button>
              </div>
            </div>
          `;
          if (ownerMenuCat === 'All') {
            const grouped = new Map();
            for (const item of list) {
              if (!grouped.has(item.category)) grouped.set(item.category, []);
              grouped.get(item.category).push(item);
            }
            return orderMenuCategories([...grouped.keys()]).map((cat) => `
              <div style="margin-bottom:16px;">
                <div class="menu-segment-header" style="margin-bottom:8px;">
                  <h4 class="menu-segment-title" style="font-size:1rem;">${esc(cat)}</h4>
                  <span class="badge badge-neutral">${grouped.get(cat).length}</span>
                </div>
                <div style="display:grid;gap:10px;">${grouped.get(cat).map(renderRow).join('')}</div>
              </div>
            `).join('');
          }
          return `<div style="display:grid;gap:10px;">${list.map(renderRow).join('')}</div>`;
        })()}
      </div>
    ` : ''}

    ${ownerSubTab === 'tables' ? `
      <div class="card" style="margin-bottom:16px;background:var(--surface-alt);">
        <h3 style="margin:0 0 6px;font-size:1.05rem;">${icon('lock', 16)} Separate Staff Login Links</h3>
        <p style="margin:0 0 10px;color:var(--text-muted);font-size:0.82rem;">Share role-specific login URLs with your team. Guests never need a login.</p>
        <div style="display:grid;gap:8px;">
          ${ownerData.accessLinks ? [
            ['Owner Portal', ownerData.accessLinks.ownerLoginUrl, 'owner'],
            ['Counter & Billing', ownerData.accessLinks.counterLoginUrl, 'counter'],
            ['Kitchen Display (KDS)', ownerData.accessLinks.kitchenLoginUrl, 'kitchen'],
            ['Waiter Desk', ownerData.accessLinks.waiterLoginUrl, 'waiter'],
          ].map(([label, url, ico]) => `
            <div class="access-link-row">
              <div style="min-width:0;"><strong>${icon(ico, 14)} ${esc(label)}</strong><div class="access-url">${esc(url)}</div></div>
              <button type="button" class="btn btn-secondary btn-sm" data-copy-url="${esc(url)}">${icon('copy', 13)} Copy</button>
            </div>
          `).join('') : ''}
        </div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;">Tables &amp; Signed QR Sheet</h3>
            <small style="color:var(--text-muted);">Each QR opens only ${esc(restaurant.name)} at that exact table.</small>
          </div>
          <div style="display:flex;gap:8px;">
            <button id="owner-print-qr" class="btn btn-secondary btn-sm">${icon('printer', 14)} Print QR Sheet</button>
            <button id="owner-add-table" class="btn btn-primary btn-sm">+ Add Table</button>
          </div>
        </div>
        <div class="tables-qr-grid">
          ${ownerData.tables.map((t) => `
            <div class="table-qr-card">
              <div style="display:flex;justify-content:space-between;width:100%;align-items:center;">
                <strong>Table ${t.tableNumber}</strong>
                <span class="badge ${t.status === 'available' ? 'badge-green' : 'badge-amber'}">${esc(t.status)}</span>
              </div>
              <small style="color:var(--text-muted);">${esc(t.label)} (${t.capacity} seats)</small>
              <div class="qr-frame">
                <img src="/api/restaurants/${encodeURIComponent(restaurant.id)}/qr/${t.tableNumber}.svg" alt="QR Table ${t.tableNumber}" />
              </div>
              <div style="display:flex;gap:6px;width:100%;">
                ${t.signedUrl ? `<button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-copy-url="${esc(t.signedUrl)}">${icon('copy', 13)} Link</button>` : ''}
                ${t.signedUrl ? `<a class="btn btn-primary btn-sm" style="flex:1;text-decoration:none;" href="${esc(t.signedUrl)}" target="_blank" rel="noopener">${icon('externalLink', 13)} Open</a>` : ''}
              </div>
              <div style="display:flex;gap:6px;width:100%;">
                <a class="btn btn-secondary btn-sm" style="flex:1;text-decoration:none;" href="/api/restaurants/${encodeURIComponent(restaurant.id)}/qr/${t.tableNumber}.svg" download="${esc(restaurant.slug)}-table-${t.tableNumber}.svg">${icon('download', 13)} SVG</a>
                <button class="btn btn-danger btn-sm" data-del-table="${esc(t.id)}" aria-label="Delete Table ${t.tableNumber}">${icon('trash', 13)}</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${ownerSubTab === 'employees' ? `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <h3 style="margin:0;">Staff Accounts (PINs Scrypt-Hashed)</h3>
          <button id="owner-add-emp" class="btn btn-primary btn-sm">+ Add Employee</button>
        </div>
        <div style="display:grid;gap:10px;">
          ${ownerData.employees.map((e) => `
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:12px;border:1px solid var(--border);border-radius:12px;">
              <div>
                <strong>${esc(e.name)}</strong>
                <span class="badge badge-accent" style="margin-left:6px;">${esc(e.role.toUpperCase())}</span>
                <span class="badge ${e.onDuty ? 'badge-green' : 'badge-neutral'}" style="margin-left:4px;">${e.onDuty ? 'On Duty' : 'Off Duty'}</span>
                <div style="font-size:0.8rem;color:var(--text-muted);margin-top:3px;">
                  ${icon('user', 12)} Username: <code>${esc(e.username || 'unset')}</code> - ${icon('shield', 12)} Password/PIN hashed${e.role === 'waiter' ? ` - ${e.resolvedRequests || 0} calls resolved` : ''}
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-secondary btn-sm" data-edit-emp="${esc(e.id)}">${icon('edit', 13)} Edit / PIN</button>
                <button class="btn btn-secondary btn-sm" data-toggle-duty="${esc(e.id)}">${e.onDuty ? 'Set Off Duty' : 'Set On Duty'}</button>
                <button class="btn btn-danger btn-sm" data-del-emp="${esc(e.id)}">Remove</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${ownerSubTab === 'settings' ? `
      <div class="card" style="max-width:600px;">
        <h3 style="margin:0 0 12px;">Restaurant Configuration</h3>
        <form id="owner-settings-form">
          <div class="form-group">
            <label class="form-label">Restaurant Name</label>
            <input name="name" class="form-control" value="${esc(restaurant.name)}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Tagline</label>
            <input name="tagline" class="form-control" value="${esc(restaurant.tagline)}" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Cuisine Type</label>
              <input name="cuisine" class="form-control" value="${esc(restaurant.cuisine)}" />
            </div>
            <div class="form-group">
              <label class="form-label">Currency Symbol</label>
              <input name="currency" class="form-control" value="${esc(restaurant.currency)}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">VAT (%)</label>
              <input name="vatRate" type="number" step="0.5" min="0" max="30" class="form-control" value="${restaurant.vatRate}" />
            </div>
            <div class="form-group">
              <label class="form-label">Service Charge (%)</label>
              <input name="serviceChargeRate" type="number" step="0.5" min="0" max="25" class="form-control" value="${restaurant.serviceChargeRate}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Address / Branch</label>
              <input name="address" class="form-control" value="${esc(restaurant.address || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Phone Number</label>
              <input name="phone" class="form-control" value="${esc(restaurant.phone || '')}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Restaurant Banner Photo (from Computer or Phone)</label>
            <input type="hidden" name="heroImage" id="owner-hero-image-val" value="${esc(restaurant.heroImage || '')}" />
            <div class="photo-upload-box">
              <div class="photo-preview-frame" id="owner-hero-preview">
                ${restaurant.heroImage
                  ? `<img src="${esc(restaurant.heroImage)}" alt="Banner preview" />`
                  : `<span class="photo-placeholder">${icon('store', 24)}<small>Default banner</small></span>`}
              </div>
              <div class="photo-upload-controls">
                <label class="btn btn-secondary btn-sm photo-pick-btn" for="owner-hero-file">
                  ${icon('download', 14)} Upload Banner
                </label>
                <input id="owner-hero-file" type="file" accept="image/*" class="hidden-file-input" />
                <button type="button" class="btn btn-danger btn-sm ${restaurant.heroImage ? '' : 'hidden'}" id="owner-hero-clear">Remove</button>
                <small id="owner-hero-status" style="color:var(--text-muted);font-size:0.78rem;">JPG, PNG, WebP, or GIF (max 5 MB).</small>
              </div>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Payment Bangla QR (shown to customers for bKash, Nagad &amp; Card)</label>
            <input type="hidden" name="banglaQrImage" id="owner-bqr-val" value="${esc(restaurant.banglaQrImage || '')}" />
            <div class="photo-upload-box">
              <div class="photo-preview-frame" id="owner-bqr-preview" style="background:#fff;">
                ${restaurant.banglaQrImage
                  ? `<img src="${esc(restaurant.banglaQrImage)}" alt="Bangla QR preview" style="object-fit:contain;background:#fff;" />`
                  : `<span class="photo-placeholder">${icon('card', 22)}<small>No Bangla QR</small></span>`}
              </div>
              <div class="photo-upload-controls">
                <label class="btn btn-secondary btn-sm photo-pick-btn" for="owner-bqr-file">
                  ${icon('download', 14)} ${restaurant.banglaQrImage ? 'Update Bangla QR' : 'Upload Bangla QR'}
                </label>
                <input id="owner-bqr-file" type="file" accept="image/*" class="hidden-file-input" />
                <button type="button" class="btn btn-danger btn-sm ${restaurant.banglaQrImage ? '' : 'hidden'}" id="owner-bqr-clear">Remove</button>
                <small id="owner-bqr-status" style="color:var(--text-muted);font-size:0.78rem;">JPG, PNG, WebP, or GIF (max 5 MB). Click Save Settings after uploading.</small>
              </div>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Customer Quick Search Filters</label>
            <small style="color:var(--text-muted);font-size:0.78rem;display:block;margin-bottom:6px;">
              Filters shown next to the customer search bar. Add tags that match your menu and click Save Settings.
            </small>
            <input type="hidden" name="quickFiltersJson" id="owner-qf-json" value="${esc(JSON.stringify(restaurant.quickFilters || ['Vegetarian', 'Spicy']))}" />
            <div id="owner-qf-list" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              ${(restaurant.quickFilters || ['Vegetarian', 'Spicy']).map((f) => `
                <span class="badge badge-accent qf-chip">
                  ${esc(f)}
                  <button type="button" class="qf-remove-btn" data-qf-remove="${esc(f)}" aria-label="Remove ${esc(f)}">${icon('x', 12)}</button>
                </span>
              `).join('')}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input type="text" id="owner-qf-input" class="form-control" style="flex:1;min-width:180px;" maxlength="32" />
              <button type="button" class="btn btn-secondary btn-sm" id="owner-qf-add">+ Add Filter</button>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Brand Accent Color</label>
            <input name="accentColor" type="color" class="form-control" style="height:44px;padding:4px;" value="${esc(restaurant.accentColor)}" />
          </div>
          <button type="submit" class="btn btn-primary">Save Settings</button>
        </form>
      </div>
    ` : ''}
  `;
}

export function fileToCompressedDataUrl(file, maxDim = 1000, quality = 0.84) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
      return reject(new Error('Please choose a JPEG, PNG, WebP, or GIF image.'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      // Keep small GIFs intact to preserve animation if any
      if (file.type === 'image/gif' && file.size <= 2 * 1024 * 1024) {
        return resolve(dataUrl);
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx2d = canvas.getContext('2d');
        if (!ctx2d) return resolve(dataUrl);
        ctx2d.drawImage(img, 0, 0, w, h);
        const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const compressed = canvas.toDataURL(outMime, quality);
        resolve(compressed);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function getClientDefaultCust(category, basePrice = 250) {
  const cat = String(category || '').toLowerCase();
  const isDrink = cat.includes('drink') || cat.includes('mocktail') || cat.includes('juice') || cat.includes('shake') || cat.includes('beverage') || cat.includes('tea') || cat.includes('coffee') || cat.includes('smoothie');
  const isDessert = cat.includes('dessert') || cat.includes('sweet') || cat.includes('cake') || cat.includes('ice cream');
  const largeDelta = Math.round(Number(basePrice || 0) * 0.35);
  if (isDrink) {
    return {
      prefLabel: 'Ice / Sweetness Options (comma separated)',
      sizesText: `Regular Glass:0, Large Glass:${largeDelta}`,
      prefsText: 'Regular Ice, Less Ice, No Ice',
      addonsText: '',
    };
  }
  if (isDessert) {
    return {
      prefLabel: 'Sweetness Options (comma separated)',
      sizesText: `Single:0, Double:${largeDelta}`,
      prefsText: 'Classic Sweet, Less Sweet',
      addonsText: '',
    };
  }
  return {
    prefLabel: 'Spice / Taste Options (comma separated)',
    sizesText: `Regular:0, Large:${largeDelta}`,
    prefsText: 'Mild, Medium, Spicy',
    addonsText: 'Extra Sauce:35',
  };
}

function parseSizesText(raw) {
  return String(raw || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.lastIndexOf(':');
      if (idx === -1) return { name: part, delta: 0 };
      const name = part.slice(0, idx).trim();
      const delta = Math.max(0, Number(part.slice(idx + 1).trim()) || 0);
      return { name, delta };
    })
    .filter((s) => s.name);
}

function parseAddonsText(raw) {
  return String(raw || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.lastIndexOf(':');
      if (idx === -1) return { name: part, price: 0 };
      const name = part.slice(0, idx).trim();
      const price = Math.max(0, Number(part.slice(idx + 1).trim()) || 0);
      return { name, price };
    })
    .filter((a) => a.name);
}

export function openDishEditor(ctx, existing = null) {
  const { getState, openModal, closeModal, staffPost, staffPatch, toast, refreshStaffData, refreshBootstrap } = ctx;
  const { restaurant } = getState();
  let currentImageUrl = existing?.imageUrl || '';
  let uploadingPhoto = false;
  const existingCat = existing?.category || 'Main Courses';
  const isPresetCat = MENU_SEGMENTS.some((s) => s.toLowerCase() === existingCat.toLowerCase());
  const selectedPreset = isPresetCat
    ? MENU_SEGMENTS.find((s) => s.toLowerCase() === existingCat.toLowerCase())
    : '__custom__';

  const quickFilters = Array.isArray(restaurant.quickFilters)
    ? [...restaurant.quickFilters]
    : ['Vegetarian', 'Spicy'];
  const existingTags = new Set((existing?.tags || []).map((x) => x.toLowerCase()));
  if (existing?.isVeg) existingTags.add('vegetarian');
  if (existing?.isSpicy) existingTags.add('spicy');

  const basePrice = existing?.price ?? 250;
  const smartDef = getClientDefaultCust(existingCat, basePrice);
  const initSizes = existing?.customizations?.sizes
    ? existing.customizations.sizes.map((s) => `${s.name}:${s.delta || 0}`).join(', ')
    : smartDef.sizesText;
  const initPrefs = existing?.customizations?.spices
    ? existing.customizations.spices.join(', ')
    : smartDef.prefsText;
  const initAddons = existing?.customizations?.addons
    ? existing.customizations.addons.map((a) => `${a.name}:${a.price || 0}`).join(', ')
    : smartDef.addonsText;

  openModal(`
    <div class="modal-header">
      <h3 style="margin:0;">${existing ? 'Edit Dish' : 'Add New Menu Dish'}</h3>
      <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
    </div>
    <form id="dish-editor-form">
      <div class="form-group"><label class="form-label">Item Name</label><input name="name" class="form-control" value="${esc(existing?.name || '')}" required /></div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Menu Segment / Category *</label>
          <select name="categorySelect" id="dish-category-select" class="form-control" required>
            ${MENU_SEGMENTS.map((seg) => `<option value="${esc(seg)}" ${selectedPreset === seg ? 'selected' : ''}>${esc(seg)}</option>`).join('')}
            <option value="__custom__" ${selectedPreset === '__custom__' ? 'selected' : ''}>Other (Custom Segment)</option>
          </select>
        </div>
        <div class="form-group"><label class="form-label">Price (${esc(restaurant.currency)})</label><input name="price" id="dish-price-input" type="number" min="0" step="1" class="form-control" value="${basePrice}" required /></div>
      </div>
      <div class="form-group ${selectedPreset === '__custom__' ? '' : 'hidden'}" id="dish-custom-cat-wrap">
        <label class="form-label">Custom Segment Name</label>
        <input name="customCategory" id="dish-custom-cat-input" class="form-control" value="${selectedPreset === '__custom__' ? esc(existingCat) : ''}" />
      </div>
      <div class="form-group"><label class="form-label">Prep Time (mins)</label><input name="prepTimeMins" type="number" min="1" max="120" class="form-control" value="${existing?.prepTimeMins ?? 15}" /></div>

      <div class="form-group">
        <label class="form-label">Item Photo (from Computer or Phone)</label>
        <div class="photo-upload-box">
          <div class="photo-preview-frame" id="dish-photo-preview">
            ${currentImageUrl
              ? `<img src="${esc(currentImageUrl)}" alt="Dish preview" />`
              : `<span class="photo-placeholder">${icon('utensils', 24)}<small>No photo selected</small></span>`}
          </div>
          <div class="photo-upload-controls">
            <label class="btn btn-secondary btn-sm photo-pick-btn" for="dish-photo-file">
              ${icon('download', 14)} ${currentImageUrl ? 'Change Photo' : 'Upload Photo'}
            </label>
            <input id="dish-photo-file" type="file" accept="image/*" class="hidden-file-input" />
            <button type="button" class="btn btn-danger btn-sm ${currentImageUrl ? '' : 'hidden'}" id="dish-photo-clear">Remove</button>
            <small id="dish-photo-status" style="color:var(--text-muted);font-size:0.78rem;">JPG, PNG, WebP, or GIF (max 5 MB). Choose from gallery or camera.</small>
          </div>
        </div>
      </div>

      <div class="form-group"><label class="form-label">Description</label><textarea name="description" class="form-control" rows="2">${esc(existing?.description || '')}</textarea></div>

      <div class="card" style="background:var(--surface-alt);padding:12px;margin-bottom:12px;">
        <strong style="font-size:0.86rem;display:block;margin-bottom:8px;">Customization Options (Leave blank if not needed)</strong>
        <div class="form-group">
          <label class="form-label">Sizes (format: Name:ExtraPrice, comma separated)</label>
          <input name="sizesText" id="dish-sizes-input" class="form-control" value="${esc(initSizes)}" />
        </div>
        <div class="form-group">
          <label class="form-label" id="dish-prefs-label">${esc(smartDef.prefLabel)}</label>
          <input name="prefsText" id="dish-prefs-input" class="form-control" value="${esc(initPrefs)}" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Optional Add-ons (format: Name:Price, comma separated)</label>
          <input name="addonsText" id="dish-addons-input" class="form-control" value="${esc(initAddons)}" />
        </div>
      </div>

      <div class="form-group" style="margin-bottom:14px;">
        <label class="form-label">Quick Search Filters &amp; Highlights</label>
        <div id="dish-tags-list" style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
          ${quickFilters.map((f) => `
            <label style="display:inline-flex;align-items:center;gap:5px;font-size:0.86rem;">
              <input type="checkbox" name="tagItem" value="${esc(f)}" ${existingTags.has(f.toLowerCase()) ? 'checked' : ''} /> ${esc(f)}
            </label>
          `).join('')}
          <label id="dish-popular-label" style="display:inline-flex;align-items:center;gap:5px;font-size:0.86rem;">
            <input type="checkbox" name="isPopular" ${existing?.isPopular ? 'checked' : ''} /> Popular
          </label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="text" id="dish-new-filter-input" class="form-control" style="flex:1;min-width:160px;padding:7px 10px;font-size:0.86rem;" maxlength="32" />
          <button type="button" class="btn btn-secondary btn-sm" id="dish-new-filter-add">+ Add Filter</button>
        </div>
      </div>
      <button type="submit" id="dish-save-btn" class="btn btn-primary" style="width:100%;">${existing ? 'Save Changes' : 'Add Item to Menu'}</button>
    </form>
  `);

  const root = document.getElementById('modal-root');
  const previewEl = root.querySelector('#dish-photo-preview');
  const statusEl = root.querySelector('#dish-photo-status');
  const clearBtn = root.querySelector('#dish-photo-clear');
  const pickLabel = root.querySelector('.photo-pick-btn');
  const saveBtn = root.querySelector('#dish-save-btn');
  const fileInput = root.querySelector('#dish-photo-file');

  const syncPreview = () => {
    if (currentImageUrl) {
      previewEl.innerHTML = `<img src="${esc(currentImageUrl)}" alt="Dish preview" />`;
      clearBtn?.classList.remove('hidden');
      if (pickLabel) pickLabel.innerHTML = `${icon('download', 14)} Change Photo`;
    } else {
      previewEl.innerHTML = `<span class="photo-placeholder">${icon('utensils', 24)}<small>No photo selected</small></span>`;
      clearBtn?.classList.add('hidden');
      if (pickLabel) pickLabel.innerHTML = `${icon('download', 14)} Upload Photo`;
    }
  };

  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    uploadingPhoto = true;
    if (saveBtn) saveBtn.disabled = true;
    if (statusEl) statusEl.textContent = 'Uploading photo...';
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1000, 0.84);
      const uploaded = await staffPost(`/api/restaurants/${restaurant.id}/menu/upload-image`, { dataUrl });
      currentImageUrl = uploaded.imageUrl;
      syncPreview();
      if (statusEl) statusEl.textContent = 'Photo uploaded and ready.';
      toast('Dish photo uploaded.', 'success');
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      toast(err.message, 'error');
    } finally {
      uploadingPhoto = false;
      if (saveBtn) saveBtn.disabled = false;
      fileInput.value = '';
    }
  });

  clearBtn?.addEventListener('click', () => {
    currentImageUrl = '';
    syncPreview();
    if (statusEl) statusEl.textContent = 'Photo removed. Default plate graphic will be used.';
  });

  const catSelect = root.querySelector('#dish-category-select');
  const customCatWrap = root.querySelector('#dish-custom-cat-wrap');
  const customCatInput = root.querySelector('#dish-custom-cat-input');
  const sizesInp = root.querySelector('#dish-sizes-input');
  const prefsInp = root.querySelector('#dish-prefs-input');
  const prefsLabel = root.querySelector('#dish-prefs-label');
  const addonsInp = root.querySelector('#dish-addons-input');
  const priceInp = root.querySelector('#dish-price-input');
  let custTouched = Boolean(existing);
  [sizesInp, prefsInp, addonsInp].forEach((el) => el?.addEventListener('input', () => { custTouched = true; }));

  catSelect?.addEventListener('change', () => {
    const isCustom = catSelect.value === '__custom__';
    customCatWrap?.classList.toggle('hidden', !isCustom);
    if (customCatInput) customCatInput.required = isCustom;
    const def = getClientDefaultCust(isCustom ? customCatInput?.value : catSelect.value, Number(priceInp?.value || 250));
    if (prefsLabel) prefsLabel.textContent = def.prefLabel;
    if (!custTouched) {
      if (sizesInp) sizesInp.value = def.sizesText;
      if (prefsInp) prefsInp.value = def.prefsText;
      if (addonsInp) addonsInp.value = def.addonsText;
    }
  });

  // Inline add-filter inside Add/Edit Dish modal
  const newFilterInput = root.querySelector('#dish-new-filter-input');
  const newFilterBtn = root.querySelector('#dish-new-filter-add');
  const tagsListEl = root.querySelector('#dish-tags-list');
  const popularLabelEl = root.querySelector('#dish-popular-label');
  const addInlineFilter = async () => {
    const val = (newFilterInput?.value || '').trim().slice(0, 32);
    if (!val) return;
    if (quickFilters.some((x) => x.toLowerCase() === val.toLowerCase())) {
      const existingChk = [...(tagsListEl?.querySelectorAll('input[name="tagItem"]') || [])]
        .find((c) => c.value.toLowerCase() === val.toLowerCase());
      if (existingChk) existingChk.checked = true;
      if (newFilterInput) newFilterInput.value = '';
      return toast('Filter already exists and is now selected.', 'info');
    }
    if (quickFilters.length >= 16) return toast('Maximum 16 quick filters allowed.', 'error');
    if (newFilterBtn) newFilterBtn.disabled = true;
    try {
      const nextList = [...quickFilters, val];
      await staffPatch(`/api/restaurants/${restaurant.id}/settings`, { quickFilters: nextList });
      quickFilters.push(val);
      restaurant.quickFilters = [...nextList];
      const lbl = document.createElement('label');
      lbl.style.cssText = 'display:inline-flex;align-items:center;gap:5px;font-size:0.86rem;';
      lbl.innerHTML = `<input type="checkbox" name="tagItem" value="${esc(val)}" checked /> ${esc(val)}`;
      if (popularLabelEl && tagsListEl) tagsListEl.insertBefore(lbl, popularLabelEl);
      else tagsListEl?.appendChild(lbl);
      if (newFilterInput) newFilterInput.value = '';
      toast(`Filter "${val}" added and selected.`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      if (newFilterBtn) newFilterBtn.disabled = false;
    }
  };
  newFilterBtn?.addEventListener('click', addInlineFilter);
  newFilterInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addInlineFilter(); }
  });

  root.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
  root.querySelector('#dish-editor-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (uploadingPhoto) return toast('Please wait for the photo upload to finish.', 'info');
    const fd = new FormData(e.target);
    const chosenCat = fd.get('categorySelect') === '__custom__'
      ? String(fd.get('customCategory') || '').trim()
      : String(fd.get('categorySelect') || 'Main Courses');
    if (!chosenCat) return toast('Please enter a menu segment name.', 'error');
    const tags = fd.getAll('tagItem').map((t) => String(t).trim()).filter(Boolean);
    const lowerTags = new Set(tags.map((t) => t.toLowerCase()));
    const customizations = {
      sizes: parseSizesText(fd.get('sizesText')),
      spices: String(fd.get('prefsText') || '').split(',').map((s) => s.trim()).filter(Boolean),
      addons: parseAddonsText(fd.get('addonsText')),
    };
    const payload = {
      name: fd.get('name'), category: chosenCat, price: Number(fd.get('price')),
      prepTimeMins: Number(fd.get('prepTimeMins')), artKey: existing?.artKey || 'plate',
      imageUrl: currentImageUrl || '/images/food/plate.jpg', description: fd.get('description'),
      tags,
      isVeg: lowerTags.has('vegetarian') || lowerTags.has('veg'),
      isSpicy: lowerTags.has('spicy'),
      isPopular: fd.get('isPopular') === 'on',
      customizations,
    };
    try {
      if (existing) { await staffPatch(`/api/restaurants/${restaurant.id}/menu/${existing.id}`, payload); toast('Dish updated!', 'success'); }
      else { await staffPost(`/api/restaurants/${restaurant.id}/menu`, payload); toast('New dish added!', 'success'); }
      closeModal();
      await Promise.all([refreshStaffData(), refreshBootstrap()]);
      document.dispatchEvent(new CustomEvent('dinepulse:rerender'));
    } catch (err) { toast(err.message, 'error'); }
  });
}
