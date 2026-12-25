import { esc, shortId, fmtMoney, timeAgo, dishPhotoHtml, dishPhotoUrl, orderStatusBadge, orderMenuCategories } from './art.js';
import { t } from './i18n.js';
import { icon } from './icons.js';

export function renderMenuCardsHtml(ctx) {
  const { getState, cs } = ctx;
  const { restaurant, menu } = getState();
  const q = cs.searchQuery.trim().toLowerCase();
  const activeFilters = cs.activeFilters instanceof Set ? cs.activeFilters : new Set();
  const filtered = menu.filter((m) => {
    if (cs.activeCategory === 'Popular' && !m.isPopular) return false;
    else if (cs.activeCategory !== 'All' && cs.activeCategory !== 'Popular' && m.category !== cs.activeCategory) return false;
    if (activeFilters.size > 0) {
      const itemTagSet = new Set((m.tags || []).map((x) => x.toLowerCase()));
      if (m.isVeg) { itemTagSet.add('vegetarian'); itemTagSet.add('veg'); }
      if (m.isSpicy) itemTagSet.add('spicy');
      for (const f of activeFilters) {
        if (!itemTagSet.has(f.toLowerCase())) return false;
      }
    }
    if (q && !m.name.toLowerCase().includes(q) && !m.description.toLowerCase().includes(q) && !m.category.toLowerCase().includes(q)) return false;
    return true;
  });

  if (filtered.length === 0) {
    return `<div class="card" style="text-align:center;padding:34px;"><p style="margin:0;color:var(--text-muted);">${esc(t('noDishes'))}</p></div>`;
  }

  const renderCard = (item) => `
    <article class="dish-card ${item.available ? '' : 'sold-out'}">
      <div class="dish-art">
        ${dishPhotoHtml(item)}
        <div class="dish-media-scrim"></div>
        <div class="dish-tags">
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${item.isPopular ? `<span class="badge badge-accent">${icon('star', 12)} ${esc(t('popularOnly'))}</span>` : ''}
            ${item.isVeg ? `<span class="badge badge-green">${icon('leaf', 12)} Veg</span>` : ''}
            ${item.isSpicy ? `<span class="badge badge-red">${icon('flame', 12)} ${esc(t('spicyOnly'))}</span>` : ''}
            ${(item.tags || []).filter((tg) => !['vegetarian', 'veg', 'spicy'].includes(tg.toLowerCase())).slice(0, 2).map((tg) => `<span class="badge badge-blue">${esc(tg)}</span>`).join('')}
          </div>
          <span class="badge" style="background:rgba(20,17,14,0.72);color:#fff;">${icon('clock', 12)} ${item.prepTimeMins}m</span>
        </div>
      </div>
      <div class="dish-body">
        <h3 class="dish-title">${esc(item.name)}</h3>
        <p class="dish-desc">${esc(item.description)}</p>
        <div class="dish-footer">
          <span class="price">${fmtMoney(restaurant.currency, item.price)}</span>
          ${item.available
            ? `<div style="display:flex;gap:6px;">
                <button class="btn btn-secondary btn-sm" data-quick-add="${esc(item.id)}">+ ${esc(t('add'))}</button>
                <button class="btn btn-primary btn-sm" data-customize-item="${esc(item.id)}">${esc(t('customize'))}</button>
              </div>`
            : `<span class="badge badge-red">${esc(t('soldOut'))}</span>`}
        </div>
      </div>
    </article>
  `;

  if (cs.activeCategory === 'All') {
    const grouped = new Map();
    for (const item of filtered) {
      const cat = item.category || 'Other';
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat).push(item);
    }
    const orderedGroups = orderMenuCategories([...grouped.keys()]);
    return `
      <div class="menu-segments-stack">
        ${orderedGroups.map((cat) => {
          const items = grouped.get(cat);
          return `
            <section class="menu-segment-section" data-segment="${esc(cat)}">
              <div class="menu-segment-header">
                <h2 class="menu-segment-title">${esc(cat)}</h2>
                <span class="badge badge-neutral">${items.length} ${items.length === 1 ? 'item' : 'items'}</span>
              </div>
              <div class="menu-grid">${items.map(renderCard).join('')}</div>
            </section>
          `;
        }).join('')}
      </div>
    `;
  }

  return `<div class="menu-grid">${filtered.map(renderCard).join('')}</div>`;
}

export function renderMenuTab(ctx) {
  const { getState, cs } = ctx;
  const { restaurant, menu } = getState();
  const catCounts = { All: menu.length, Popular: menu.filter((m) => m.isPopular).length };
  for (const m of menu) catCounts[m.category] = (catCounts[m.category] || 0) + 1;
  const distinctCats = orderMenuCategories([...new Set(menu.map((m) => m.category))]);
  const categories = ['All', 'Popular', ...distinctCats];
  const picks = menu.filter((m) => m.available && m.isPopular).slice(0, 6);

  return `
    ${picks.length ? `
      <div style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:0.95rem;">${icon('star', 16)} ${esc(t('chefsPicks'))}</strong>
        </div>
        <div class="popular-scroll-row">
          ${picks.map((p) => `
            <div class="popular-chip-card">
              <img src="${esc(dishPhotoUrl(p))}" alt="${esc(p.name)}" loading="lazy" />
              <div style="min-width:0;flex:1;">
                <div style="font-weight:800;font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</div>
                <div style="font-size:0.8rem;color:var(--accent-dark);font-weight:800;">${fmtMoney(restaurant.currency, p.price)}</div>
              </div>
              <button class="btn btn-primary btn-sm" data-quick-add="${esc(p.id)}" aria-label="Add ${esc(p.name)}">+</button>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="sticky-menu-bar">
      <div class="filter-bar" style="margin-bottom:10px;">
        <input id="menu-search" class="search-input" placeholder="${esc(t('searchPlaceholder'))}" value="${esc(cs.searchQuery)}" />
        ${(Array.isArray(restaurant.quickFilters) ? restaurant.quickFilters : ['Vegetarian', 'Spicy']).map((f) => {
          const fl = f.toLowerCase();
          const isActive = cs.activeFilters instanceof Set && cs.activeFilters.has(fl);
          const ico = (fl === 'vegetarian' || fl === 'veg') ? icon('leaf', 14) : fl === 'spicy' ? icon('flame', 14) : '';
          return `<button type="button" class="cat-pill ${isActive ? 'active' : ''}" data-quick-filter="${esc(fl)}">${ico}${ico ? ' ' : ''}${esc(f)}</button>`;
        }).join('')}
      </div>
      <div class="cat-pills">
        ${categories.map((cat) => `
          <button class="cat-pill ${cs.activeCategory === cat ? 'active' : ''}" data-cat="${esc(cat)}">
            ${esc(cat)} (${catCounts[cat] || 0})
          </button>
        `).join('')}
      </div>
    </div>

    <div id="menu-grid-wrap">${renderMenuCardsHtml(ctx)}</div>
  `;
}

export function renderOrdersTab(ctx) {
  const { restaurant, tableState } = ctx.getState();
  const orders = tableState?.orders || [];
  const steps = [
    { key: 'pending_approval', label: '1. Received' },
    { key: 'accepted', label: '2. Approved' },
    { key: 'preparing', label: '3. Cooking' },
    { key: 'ready', label: '4. Ready' },
    { key: 'completed', label: '5. Served' },
  ];

  if (orders.length === 0) {
    return `
      <div class="card" style="text-align:center;padding:34px;">
        <h3 style="margin:0 0 6px;">${esc(t('noOrders'))}</h3>
        <p style="margin:0 0 14px;color:var(--text-muted);">${esc(t('noOrdersDesc'))}</p>
        <button class="btn btn-primary" data-jump-tab="menu">${esc(t('exploreMenu'))}</button>
      </div>
    `;
  }

  return `
    <div style="display:grid;gap:14px;">
      ${orders.map((ord) => {
        const curIdx = steps.findIndex((s) => s.key === ord.status);
        return `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <div>
                <strong>Order #${esc(shortId(ord.id))}</strong>
                <span style="color:var(--text-muted);font-size:0.84rem;margin-left:8px;">${timeAgo(ord.createdAt)} • ${esc(ord.customerName)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                ${orderStatusBadge(ord.status)}
                <strong>${fmtMoney(restaurant.currency, ord.subtotal)}</strong>
              </div>
            </div>
            ${ord.status === 'rejected' ? `
              <div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--red-soft);color:var(--red);font-size:0.88rem;">
                <strong>Declined:</strong> ${esc(ord.rejectionReason || 'Unavailable')}
              </div>
            ` : `
              <div class="order-timeline">
                ${steps.map((st, idx) => `<div class="timeline-step ${idx < curIdx ? 'done' : idx === curIdx ? 'current' : ''}">${st.label}</div>`).join('')}
              </div>
            `}
            <div style="margin-top:12px;border-top:1px dashed var(--border);padding-top:10px;display:grid;gap:6px;">
              ${ord.items.map((it) => `
                <div style="display:flex;justify-content:space-between;font-size:0.88rem;">
                  <span><strong>${it.quantity}× ${esc(it.itemName)}</strong> <small style="color:var(--text-muted);">(${esc(it.selectedSize)}, ${esc(it.selectedSpice)}${it.addons.length ? `, +${esc(it.addons.map((a) => a.name).join(', '))}` : ''})</small></span>
                  <span>${fmtMoney(restaurant.currency, it.lineTotal)}</span>
                </div>
              `).join('')}
              ${ord.notes ? `<div style="font-size:0.82rem;color:var(--text-muted);">Note: ${esc(ord.notes)}</div>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export function renderWaiterTab(ctx) {
  const { tableNumber, tableState } = ctx.getState();
  const requests = tableState?.waiterRequests || [];
  const quickButtons = [
    ['water', 'droplet', t('water')],
    ['cutlery', 'utensils', t('cutlery')],
    ['napkins', 'receipt', t('napkins')],
    ['condiments', 'flame', t('condiments')],
    ['cleaning', 'sparkles', t('cleaning')],
    ['high_chair', 'chair', t('highChair')],
    ['takeaway', 'package', t('takeaway')],
    ['waiter', 'bell', t('callWaiter')],
  ];

  return `
    <div class="card" style="margin-bottom:18px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
        <div>
          <h2 style="margin:0 0 4px;font-size:1.22rem;">${icon('bell', 20)} ${esc(t('waiterTitle'))} - ${esc(t('table'))} ${tableNumber}</h2>
          <p style="margin:0;color:var(--text-muted);font-size:0.88rem;">${esc(t('waiterSub'))}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="ask-bill-from-waiter">
          ${icon('receipt', 15)} ${esc(t('askBillAction'))}
        </button>
      </div>
      <div class="waiter-quick-grid">
        ${quickButtons.map(([type, ico, label]) => `
          <button class="waiter-action-card" data-waiter-quick="${type}">
            <span class="waiter-icon">${icon(ico, 22)}</span>
            <span>${esc(label)}</span>
          </button>
        `).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
        <input id="waiter-custom-msg" class="form-control" style="flex:1;min-width:220px;" placeholder="${esc(t('customReqPlaceholder'))}" />
        <button id="waiter-custom-send" class="btn btn-primary">${icon('send', 15)} ${esc(t('sendReq'))}</button>
      </div>
    </div>

    <div class="card">
      <h3 style="margin:0 0 10px;">${esc(t('yourRequests'))}</h3>
      ${requests.length === 0 ? `<p style="color:var(--text-muted);margin:0;">${esc(t('noRequests'))}</p>` : `
        <div style="display:grid;gap:10px;">
          ${requests.map((r) => {
            const badgeCls = r.status === 'resolved' ? 'badge-green' : r.status === 'accepted' ? 'badge-blue' : 'badge-amber';
            const statusTxt = r.status === 'resolved'
              ? `Done (${esc(r.assignedEmployeeName || 'Staff')})`
              : r.status === 'accepted'
              ? `On the way (${esc(r.assignedEmployeeName || 'Waiter')})`
              : 'Sent to Waiter Desk';
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;">
                <div>
                  <strong>${esc(r.requestType.toUpperCase())}</strong>
                  ${r.message ? `<div style="font-size:0.84rem;color:var(--text-muted);">"${esc(r.message)}"</div>` : ''}
                  <small style="color:var(--text-muted);">${timeAgo(r.createdAt)}</small>
                </div>
                <span class="badge ${badgeCls}">${statusTxt}</span>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;
}
