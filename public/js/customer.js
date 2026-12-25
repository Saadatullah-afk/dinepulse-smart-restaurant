import { esc, fmtMoney, restaurantHeroImage } from './art.js';
import { t } from './i18n.js';
import { icon } from './icons.js';
import { createGamesController } from './games.js';
import { openDishModal, openCartModal } from './customer-modals.js?v=15';
import { renderMenuCardsHtml, renderMenuTab, renderOrdersTab, renderWaiterTab } from './customer-tabs.js?v=15';
import { renderBillingTab } from './customer-billing.js?v=15';

export function createCustomerView({
  getState,
  apiFetch,
  apiPost,
  toast,
  openModal,
  closeModal,
  refreshTableState,
  setReceiptId,
}) {
  let savedGuestName = '';
  try { savedGuestName = localStorage.getItem('dinepulse_guest_name') || ''; } catch {}

  const cs = {
    activeTab: 'menu',
    searchQuery: '',
    activeCategory: 'All',
    activeFilters: new Set(),
    customerName: savedGuestName,
    orderNotes: '',
    selectedPayMethod: 'bkash',
    payPhoneOrCard: '',
    feedbackRating: 5,
    feedbackComment: '',
    feedbackSubmittedForBill: new Set(),
    splitCount: 1,
  };

  function sharedCart() {
    const c = getState().tableState?.cart;
    if (c && Array.isArray(c.items)) return c;
    return { items: [], itemCount: 0, subtotal: 0 };
  }

  function setSharedCart(cart) {
    const st = getState();
    if (st.tableState) st.tableState.cart = cart;
  }

  function setGuestName(name) {
    cs.customerName = name;
    try { localStorage.setItem('dinepulse_guest_name', name); } catch {}
  }

  async function quickAddItem(item) {
    if (!item || !item.available) return;
    const { restaurant, tableNumber } = getState();
    const sizes = item.customizations?.sizes?.length ? item.customizations.sizes : [{ name: 'Regular', delta: 0 }];
    const spices = item.customizations?.spices?.length ? item.customizations.spices : ['Standard'];
    const defaultSize = sizes[0];
    const defaultSpice = spices[0];
    try {
      const res = await apiPost(`/api/restaurants/${encodeURIComponent(restaurant.id)}/tables/${tableNumber}/cart/items`, {
        menuItemId: item.id,
        quantity: 1,
        selectedSize: defaultSize.name,
        selectedSpice: defaultSpice,
        addons: [],
        notes: '',
        addedBy: cs.customerName || 'Table Guest',
      });
      if (res.cart) setSharedCart(res.cart);
      toast(`Added ${item.name} to Table ${tableNumber} shared cart.`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const gamesCtrl = createGamesController({
    getContext: () => ({ restaurant: getState().restaurant, tableNumber: getState().tableNumber }),
    apiPost,
    toast,
    onLeaderboardUpdated: (lb) => { getState().leaderboard = lb; },
  });

  function resetForContext() {
    cs.activeTab = 'menu';
    cs.searchQuery = '';
    cs.activeCategory = 'All';
    cs.activeFilters = new Set();
    cs.orderNotes = '';
    cs.selectedPayMethod = 'bkash';
    cs.payPhoneOrCard = '';
    cs.feedbackRating = 5;
    cs.feedbackComment = '';
    cs.feedbackSubmittedForBill = new Set();
    cs.splitCount = 1;
  }

  function setTab(tab) { cs.activeTab = tab; }
  function cartSubtotal() { return sharedCart().subtotal; }
  function cartCount() { return sharedCart().itemCount; }

  const ctx = {
    getState, apiFetch, apiPost, toast, openModal, closeModal,
    refreshTableState, setReceiptId, cs, sharedCart, setSharedCart,
    setGuestName, cartSubtotal, quickAddItem,
  };

  function computeEstMins(order, menu) {
    if (!order?.items?.length) return 15;
    let maxMins = 0;
    for (const it of order.items) {
      const m = menu.find((x) => x.id === it.menuItemId);
      if (m && m.prepTimeMins > maxMins) maxMins = m.prepTimeMins;
    }
    return maxMins || 15;
  }

  function render() {
    const { restaurant, tableNumber, tableState, leaderboard, menu } = getState();
    const activeOrders = (tableState?.orders || []).filter((o) => !['completed', 'rejected'].includes(o.status));
    const activeOrdersCount = activeOrders.length;
    const count = cartCount();
    const firstActive = activeOrders[0];
    const estMins = computeEstMins(firstActive, menu);

    return `
      <section class="customer-hero">
        <img class="customer-hero-bg" src="${esc(restaurantHeroImage(restaurant))}" alt="${esc(restaurant.name)}" />
        <div class="customer-hero-scrim"></div>
        <div>
          <span class="badge" style="background:rgba(255,255,255,0.22);color:#fff;margin-bottom:6px;backdrop-filter:blur(4px);">
            ${icon('utensils', 14)} ${esc(t('orderingFor'))}: ${esc(tableState?.table?.label || `${t('table')} ${tableNumber}`)}
          </span>
          <h1 style="margin:0;font-size:1.65rem;">${esc(restaurant.name)}</h1>
          <p style="margin:3px 0 0;opacity:0.92;font-size:0.9rem;">${esc(restaurant.tagline)}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.22);color:#fff;border:1px solid rgba(255,255,255,0.4);backdrop-filter:blur(4px);" data-open-cart>
            ${icon('cart', 15)} ${esc(t('cart'))} (${count})
          </button>
        </div>
      </section>

      ${firstActive ? `
        <button type="button" class="active-order-banner" data-jump-tab="orders">
          <span>${icon('clock', 16)} <strong>${esc(t('activeOrderPrep'))}</strong> (${esc(t('estMins', { m: estMins }))})</span>
          <span class="badge badge-amber">${esc(firstActive.status.replace('_', ' '))}</span>
        </button>
      ` : ''}

      <div class="action-tiles-4">
        <button class="action-tile ${cs.activeTab === 'menu' ? 'active' : ''}" data-cust-tab="menu">
          <span class="tile-ico">${icon('menu', 20)}</span>
          <span>${esc(t('menu'))}</span>
        </button>
        <button class="action-tile ${cs.activeTab === 'waiter' ? 'active' : ''}" data-cust-tab="waiter">
          <span class="tile-ico">${icon('bell', 20)}</span>
          <span>${esc(t('waiterHelp'))}</span>
        </button>
        <button class="action-tile ${cs.activeTab === 'games' ? 'active' : ''}" data-cust-tab="games">
          <span class="tile-ico">${icon('gamepad', 20)}</span>
          <span>${esc(t('games'))}</span>
        </button>
        <button class="action-tile ${cs.activeTab === 'billing' ? 'active' : ''}" data-cust-tab="billing">
          <span class="tile-ico">${icon('receipt', 20)}</span>
          <span>${esc(t('billPay'))} ${tableState?.openBill?.status === 'sent' ? '<span class="status-dot-inline"></span>' : ''}</span>
        </button>
      </div>

      <nav class="customer-tabs" aria-label="Customer Navigation">
        <button class="tab-btn ${cs.activeTab === 'menu' ? 'active' : ''}" data-cust-tab="menu">${icon('menu', 15)} ${esc(t('menu'))}</button>
        <button class="tab-btn ${cs.activeTab === 'orders' ? 'active' : ''}" data-cust-tab="orders">
          ${icon('clock', 15)} ${esc(t('orders'))} ${activeOrdersCount ? `(${activeOrdersCount})` : ''}
        </button>
        <button class="tab-btn ${cs.activeTab === 'waiter' ? 'active' : ''}" data-cust-tab="waiter">${icon('bell', 15)} ${esc(t('waiterHelp'))}</button>
        <button class="tab-btn ${cs.activeTab === 'games' ? 'active' : ''}" data-cust-tab="games">${icon('gamepad', 15)} ${esc(t('games'))}</button>
        <button class="tab-btn ${cs.activeTab === 'billing' ? 'active' : ''}" data-cust-tab="billing">
          ${icon('receipt', 15)} ${esc(t('billPay'))} ${tableState?.openBill?.status === 'sent' ? '<span class="status-dot-inline"></span>' : ''}
        </button>
      </nav>

      <div id="customer-tab-body">
        ${cs.activeTab === 'menu' ? renderMenuTab(ctx)
          : cs.activeTab === 'orders' ? renderOrdersTab(ctx)
          : cs.activeTab === 'waiter' ? renderWaiterTab(ctx)
          : cs.activeTab === 'games' ? gamesCtrl.render(leaderboard)
          : renderBillingTab(ctx)}
      </div>

      <footer class="cust-powered-footer">${esc(t('poweredBy'))}</footer>

      ${count > 0 && cs.activeTab !== 'billing' ? `
        <div class="sticky-cart-bar">
          <div>
            <strong>${count} ${esc(count > 1 ? t('itemsInCart') : t('itemInCart'))}</strong>
            <span style="opacity:0.85;margin-left:8px;">${fmtMoney(restaurant.currency, cartSubtotal())}</span>
          </div>
          <button class="btn btn-primary btn-sm" data-open-cart>${esc(t('viewOrder'))} →</button>
        </div>
      ` : ''}

      <nav class="mobile-bottom-nav" aria-label="Mobile Navigation">
        <button class="mobile-nav-btn ${cs.activeTab === 'menu' ? 'active' : ''}" data-cust-tab="menu">${icon('menu', 18)}<span>${esc(t('menu'))}</span></button>
        <button class="mobile-nav-btn ${cs.activeTab === 'orders' ? 'active' : ''}" data-cust-tab="orders">${icon('clock', 18)}<span>${esc(t('orders'))}${activeOrdersCount ? ` (${activeOrdersCount})` : ''}</span></button>
        <button class="mobile-nav-btn ${cs.activeTab === 'waiter' ? 'active' : ''}" data-cust-tab="waiter">${icon('bell', 18)}<span>${esc(t('waiterHelp'))}</span></button>
        <button class="mobile-nav-btn ${cs.activeTab === 'games' ? 'active' : ''}" data-cust-tab="games">${icon('gamepad', 18)}<span>${esc(t('games'))}</span></button>
        <button class="mobile-nav-btn ${cs.activeTab === 'billing' ? 'active' : ''}" data-cust-tab="billing">${icon('receipt', 18)}<span>${esc(t('billPay'))}</span></button>
      </nav>
    `;
  }

  function bindEvents(container, rerender) {
    const { restaurant, tableNumber, menu, tableState } = getState();

    container.querySelectorAll('[data-cust-tab], [data-jump-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        cs.activeTab = b.dataset.custTab || b.dataset.jumpTab;
        rerender();
      });
    });

    container.querySelectorAll('[data-open-cart]').forEach((b) => {
      b.addEventListener('click', () => openCartModal(ctx));
    });

    const bindMenuItemButtons = () => {
      container.querySelectorAll('[data-customize-item]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = menu.find((m) => m.id === b.dataset.customizeItem);
          if (item) openDishModal(ctx, item);
        });
      });
      container.querySelectorAll('[data-quick-add]').forEach((b) => {
        b.addEventListener('click', async () => {
          const item = menu.find((m) => m.id === b.dataset.quickAdd);
          if (item) {
            b.disabled = true;
            await quickAddItem(item);
            b.disabled = false;
            rerender();
          }
        });
      });
    };

    const refreshMenuGridOnly = () => {
      const wrap = container.querySelector('#menu-grid-wrap');
      if (wrap) {
        wrap.innerHTML = renderMenuCardsHtml(ctx);
        bindMenuItemButtons();
      }
    };

    container.querySelector('#menu-search')?.addEventListener('input', (e) => {
      cs.searchQuery = e.target.value;
      refreshMenuGridOnly();
    });

    container.querySelectorAll('[data-quick-filter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const key = e.currentTarget.dataset.quickFilter;
        if (cs.activeFilters.has(key)) cs.activeFilters.delete(key);
        else cs.activeFilters.add(key);
        e.currentTarget.classList.toggle('active', cs.activeFilters.has(key));
        refreshMenuGridOnly();
      });
    });

    container.querySelectorAll('[data-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        cs.activeCategory = b.dataset.cat;
        container.querySelectorAll('[data-cat]').forEach((x) => {
          x.classList.toggle('active', x.dataset.cat === cs.activeCategory);
        });
        refreshMenuGridOnly();
      });
    });

    bindMenuItemButtons();

    container.querySelectorAll('[data-waiter-quick]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          await apiPost(`/api/restaurants/${restaurant.id}/tables/${tableNumber}/waiter-requests`, {
            requestType: b.dataset.waiterQuick, message: '',
          });
          await refreshTableState();
          toast('Waiter request sent! Staff notified.', 'success');
          rerender();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    container.querySelector('#ask-bill-from-waiter')?.addEventListener('click', () => {
      cs.activeTab = 'billing';
      rerender();
    });

    container.querySelector('#waiter-custom-send')?.addEventListener('click', async () => {
      const msg = container.querySelector('#waiter-custom-msg')?.value.trim() || '';
      if (!msg) return toast('Please enter a message for the waiter', 'error');
      try {
        await apiPost(`/api/restaurants/${restaurant.id}/tables/${tableNumber}/waiter-requests`, {
          requestType: 'other', message: msg,
        });
        await refreshTableState();
        toast('Custom request sent to waiter desk!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });

    if (cs.activeTab === 'games') gamesCtrl.bindEvents(container, rerender);

    container.querySelector('#request-bill-btn')?.addEventListener('click', async () => {
      try {
        await apiPost(`/api/restaurants/${restaurant.id}/tables/${tableNumber}/bill-request`, {});
        await refreshTableState();
        toast('Bill requested! Counter is preparing your digital bill.', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-pay-method]').forEach((b) => {
      b.addEventListener('click', () => { cs.selectedPayMethod = b.dataset.payMethod; rerender(); });
    });

    container.querySelectorAll('[data-split-n]').forEach((b) => {
      b.addEventListener('click', () => { cs.splitCount = Number(b.dataset.splitN) || 1; rerender(); });
    });

    container.querySelector('#pay-ref-input')?.addEventListener('input', (e) => { cs.payPhoneOrCard = e.target.value; });

    container.querySelector('#confirm-pay-btn')?.addEventListener('click', async () => {
      const openBill = tableState?.openBill;
      if (!openBill) return;
      try {
        const res = await apiPost(
          `/api/restaurants/${restaurant.id}/tables/${tableNumber}/bills/${openBill.id}/pay`,
          { paymentMethod: cs.selectedPayMethod }
        );
        if (res.receipt?.id) setReceiptId(res.receipt.id);
        await refreshTableState();
        toast(
          res.waiterNotified
            ? 'Waiter notified to collect cash payment from your table. Here is your receipt.'
            : 'Payment complete! Here is your digital receipt.',
          'success'
        );
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });

    container.querySelector('#ask-payment-help-btn')?.addEventListener('click', async () => {
      try {
        await apiPost(`/api/restaurants/${restaurant.id}/tables/${tableNumber}/waiter-requests`, {
          requestType: 'payment_help',
          message: `Need waiter assistance for bill payment at Table ${tableNumber}`,
        });
        await refreshTableState();
        toast('Waiter notified to assist with your payment!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });

    container.querySelector('#new-session-btn')?.addEventListener('click', async () => {
      try {
        await apiPost(`/api/restaurants/${encodeURIComponent(restaurant.id)}/tables/${tableNumber}/session/reset`, {});
        setReceiptId(null);
        await refreshTableState();
        cs.activeTab = 'menu';
        toast('New dining session started.', 'success');
        rerender();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    container.querySelector('#print-receipt-btn')?.addEventListener('click', () => window.print());

    container.querySelector('#download-receipt-btn')?.addEventListener('click', () => {
      const r = tableState?.paidReceipt;
      if (!r) return;
      const lines = [
        `=== ${restaurant.name} ===`,
        `Receipt #: ${r.receiptNumber}`,
        `Table: ${r.tableNumber}`,
        `Paid At: ${new Date(r.paidAt).toLocaleString()}`,
        `Method: ${(r.paymentMethod || 'unknown').toUpperCase()}`,
        `------------------------------`,
        ...r.orders.flatMap((o) => o.items.map((it) => `${it.quantity}x ${it.itemName} (${it.selectedSize}) - ${restaurant.currency}${it.lineTotal}`)),
        `------------------------------`,
        `Subtotal: ${restaurant.currency}${r.subtotal}`,
        `VAT (${r.vatRate}%): ${restaurant.currency}${r.vatAmount}`,
        `Service (${r.serviceChargeRate}%): ${restaurant.currency}${r.serviceChargeAmount}`,
        r.discountAmount > 0 ? `Discount: -${restaurant.currency}${r.discountAmount}` : null,
        `TOTAL PAID: ${restaurant.currency}${r.totalAmount}`,
        `Thank you for dining with DinePulse!`,
      ].filter(Boolean).join('\n');
      const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${r.receiptNumber}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    });

    container.querySelectorAll('[data-rate-star]').forEach((b) => {
      b.addEventListener('click', () => { cs.feedbackRating = Number(b.dataset.rateStar); rerender(); });
    });

    container.querySelector('#feedback-comment')?.addEventListener('input', (e) => { cs.feedbackComment = e.target.value; });

    container.querySelector('#submit-feedback-btn')?.addEventListener('click', async () => {
      const r = tableState?.paidReceipt;
      if (!r) return;
      try {
        await apiPost(`/api/restaurants/${restaurant.id}/tables/${tableNumber}/feedback`, {
          rating: cs.feedbackRating, comment: cs.feedbackComment, billId: r.id,
        });
        cs.feedbackSubmittedForBill.add(r.id);
        cs.feedbackComment = '';
        toast('Thank you for rating your experience!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  return { render, bindEvents, setTab, resetForContext };
}
