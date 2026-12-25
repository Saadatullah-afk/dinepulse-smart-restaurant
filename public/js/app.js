import { esc, shortId, restaurantHeroImage } from './art.js';
import { getLang, setLang, t } from './i18n.js';
import { icon, playChime } from './icons.js';
import { renderHub, bindHubEvents } from './hub.js';
import { renderRegisterPage, bindRegisterEvents } from './register.js?v=10';
import { createCustomerView } from './customer.js?v=15';
import { createStaffView } from './staff.js?v=15';

const state = {
  mode: 'hub', // 'hub' | 'register' | 'customer' | 'counter' | 'kitchen' | 'waiter' | 'owner' | 'qr_error'
  restaurants: [],
  restaurant: null,
  tables: [],
  menu: [],
  tableNumber: 1,
  tableToken: null,
  tableState: null,
  receiptId: null,
  leaderboard: { topScores: [], tableStandings: [] },
  staffSessions: {}, // keyed by restaurantId -> { token, id, name, role }
  staffDash: null,
  ownerData: null,
  sseConnected: false,
  isQrGuest: false,
  staffScoped: false,
  qrErrorMessage: '',
  registeredResult: null,
};

let eventSource = null;
let pollTimer = null;

function stopAutoSync() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function startAutoSync() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    if (document.visibilityState !== 'visible' || !state.restaurant) return;
    const modalOpen = !document.getElementById('modal-root')?.classList.contains('hidden');
    const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (modalOpen || isTyping) return;
    try {
      if (state.mode === 'customer') {
        await refreshTableState();
        renderMain();
      } else if (['counter', 'kitchen', 'waiter', 'owner'].includes(state.mode)) {
        await refreshStaffData();
        renderMain();
      }
    } catch {}
  }, 4500);
}

function toast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  while (root.children.length >= 2) {
    root.firstElementChild?.remove();
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3200);
}

function openModal(html) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-panel">${html}</div>`;
  root.classList.remove('hidden');
}

function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  root.innerHTML = '';
}

async function apiFetch(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.tableToken && url.includes('/tables/')) headers['x-table-token'] = state.tableToken;
  const res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function apiPost(url, body) {
  return apiFetch(url, { method: 'POST', body: JSON.stringify(body) });
}

function applyAccentColor() {
  const color = state.restaurant?.accentColor || '#E85D26';
  document.documentElement.style.setProperty('--accent', color);
}

function navigateTo(pathname, nextMode = null) {
  if (window.location.pathname !== pathname) {
    window.history.pushState({}, '', pathname);
  }
  if (nextMode) {
    state.mode = nextMode;
    renderTopbar();
    renderMain();
  }
}

async function loadRestaurants() {
  const data = await apiFetch('/api/restaurants');
  state.restaurants = data.restaurants;
  if (state.restaurant && !state.restaurants.some((r) => r.id === state.restaurant.id)) {
    state.restaurant = null;
  }
  if (!state.restaurant && state.restaurants.length > 0) {
    state.restaurant = state.restaurants[0];
  }
}

async function refreshBootstrap(slugOrId = state.restaurant?.id, tableNum = state.tableNumber, { strictQr = false } = {}) {
  if (!slugOrId) return;
  const qs = new URLSearchParams();
  if (tableNum !== null && tableNum !== undefined) qs.set('table', String(tableNum));
  if (state.tableToken) qs.set('t', state.tableToken);
  if (state.receiptId) qs.set('receiptId', state.receiptId);
  if (strictQr) qs.set('strictQr', '1');
  const data = await apiFetch(`/api/restaurants/${encodeURIComponent(slugOrId)}/bootstrap?${qs.toString()}`);
  state.restaurant = data.restaurant;
  state.tables = data.tables;
  state.menu = data.menu;
  state.tableState = data.tableState;
  if (data.tableToken) state.tableToken = data.tableToken;
  state.leaderboard = data.leaderboard;
  if (!strictQr && data.tables.length && !data.tables.some((t) => t.tableNumber === state.tableNumber)) {
    state.tableNumber = data.tables[0].tableNumber;
  }
  applyAccentColor();
}

async function refreshTableState() {
  if (!state.restaurant) return;
  const qs = new URLSearchParams();
  if (state.receiptId) qs.set('receiptId', state.receiptId);
  if (state.tableToken) qs.set('t', state.tableToken);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  state.tableState = await apiFetch(
    `/api/restaurants/${encodeURIComponent(state.restaurant.id)}/tables/${state.tableNumber}/state${query}`
  );
  if (state.tableState?.restaurantBanglaQr !== undefined && state.restaurant) {
    state.restaurant.banglaQrImage = state.tableState.restaurantBanglaQr;
  }
  if (Array.isArray(state.tableState?.restaurantQuickFilters) && state.restaurant) {
    state.restaurant.quickFilters = state.tableState.restaurantQuickFilters;
  }
}

async function refreshStaffData() {
  if (!state.restaurant) return;
  const sess = state.staffSessions[state.restaurant.id];
  if (!sess) return;
  const headers = sess.token ? { 'x-staff-token': sess.token } : {};
  try {
    state.staffDash = await apiFetch(`/api/restaurants/${encodeURIComponent(state.restaurant.id)}/staff/dashboard`, { headers });
    if (sess.role === 'owner') {
      state.ownerData = await apiFetch(`/api/restaurants/${encodeURIComponent(state.restaurant.id)}/owner/overview`, { headers });
    }
  } catch (err) {
    if (
      err.status === 401 ||
      err.status === 403 ||
      err.message.toLowerCase().includes('session') ||
      err.message.toLowerCase().includes('expired') ||
      err.message.toLowerCase().includes('no longer active')
    ) {
      delete state.staffSessions[state.restaurant.id];
      state.staffDash = null;
      state.ownerData = null;
      if (err.status === 403 && err.message.toLowerCase().includes('no longer active')) {
        toast('Your staff account was set off-duty. Please contact the owner.', 'error');
      }
    }
  }
}

function connectSse() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (!state.restaurant) return;
  const restId = state.restaurant.id;
  eventSource = new EventSource(`/api/events?restaurantId=${encodeURIComponent(restId)}`);

  eventSource.addEventListener('connected', (e) => {
    state.sseConnected = true;
    try {
      const info = JSON.parse(e.data || '{}');
      if (info.serverless) {
        eventSource.close();
        eventSource = null;
        startAutoSync();
      } else {
        stopAutoSync();
      }
    } catch {
      stopAutoSync();
    }
    renderTopbar();
  });

  eventSource.onerror = () => {
    state.sseConnected = false;
    startAutoSync();
    renderTopbar();
  };

  const isUserTyping = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

  const handleLiveChange = async (eventType, payload) => {
    if (eventType === 'order:created' || eventType === 'order:updated') {
      if (state.mode === 'customer' && payload?.order?.tableNumber === state.tableNumber) {
        if (eventType === 'order:updated') {
          toast(`Order #${shortId(payload.order.id)} is now ${payload.order.status.replace('_', ' ').toUpperCase()}.`, 'success');
        }
        await refreshTableState();
        if (!isUserTyping()) renderMain();
        return;
      }
      if (state.mode === 'counter' && eventType === 'order:created') {
        playChime('order');
        toast(`New order from Table ${payload.order.tableNumber}.`, 'info');
      } else if (state.mode === 'kitchen' && payload?.order?.status === 'accepted') {
        playChime('order');
        toast(`New Kitchen Ticket for Table ${payload.order.tableNumber}.`, 'info');
      }
      if (['counter', 'kitchen', 'waiter', 'owner'].includes(state.mode)) {
        await refreshStaffData();
        if (!isUserTyping()) renderMain();
      }
      return;
    }

    if (eventType === 'waiter:created' || eventType === 'waiter:updated') {
      if (state.mode === 'customer' && payload?.request?.tableNumber === state.tableNumber && eventType === 'waiter:updated') {
        const req = payload.request;
        if (req.status === 'accepted') toast(`Waiter ${req.assignedEmployeeName} accepted your request.`, 'success');
        if (req.status === 'resolved') toast('Your table service request has been completed.', 'success');
        await refreshTableState();
        if (!isUserTyping()) renderMain();
        return;
      }
      if (state.mode === 'waiter' && eventType === 'waiter:created') {
        playChime('urgent');
        toast(`Table ${payload.request.tableNumber} requested ${payload.request.requestType}.`, 'info');
      }
      if (['counter', 'kitchen', 'waiter', 'owner'].includes(state.mode)) {
        await refreshStaffData();
        if (!isUserTyping()) renderMain();
      }
      return;
    }

    if (eventType === 'bill:requested' || eventType === 'bill:sent' || eventType === 'bill:paid') {
      if (state.mode === 'customer' && payload?.bill?.tableNumber === state.tableNumber) {
        if (eventType === 'bill:sent') toast('Your digital bill is ready to review and pay.', 'success');
        await refreshTableState();
        if (!isUserTyping()) renderMain();
        return;
      }
      if (state.mode === 'counter' && eventType === 'bill:requested') {
        playChime('order');
        toast(`Table ${payload.bill.tableNumber} requested their bill.`, 'info');
      }
      if (['counter', 'kitchen', 'waiter', 'owner'].includes(state.mode)) {
        await refreshStaffData();
        if (!isUserTyping()) renderMain();
      }
      return;
    }

    if (eventType === 'menu:updated' || eventType === 'tables:updated' || eventType === 'settings:updated') {
      if (eventType === 'settings:updated' && payload?.restaurant) {
        state.restaurant = payload.restaurant;
        applyAccentColor();
      }
      if (state.isQrGuest) {
        await refreshBootstrap(state.restaurant.slug, state.tableNumber, { strictQr: true }).catch(() => {});
      } else {
        await refreshBootstrap().catch(() => {});
        await refreshStaffData();
      }
      renderTopbar();
      if (!isUserTyping()) renderMain();
      return;
    }

    if (eventType === 'cart:updated') {
      if (state.mode === 'customer' && payload?.tableNumber === state.tableNumber) {
        if (!state.tableState) state.tableState = {};
        state.tableState.cart = payload.cart;
        if (payload.action === 'added' && payload.itemName) {
          toast(`${payload.addedBy || 'Table guest'} added ${payload.itemName} to Table ${state.tableNumber} cart.`, 'info');
        }
        document.dispatchEvent(new CustomEvent('dinepulse:cart-updated'));
        if (!isUserTyping()) renderMain();
      }
      return;
    }

    if (eventType === 'feedback:created') {
      if (state.mode === 'owner') {
        await refreshStaffData();
        if (!isUserTyping()) renderMain();
      }
      return;
    }

    if (eventType === 'leaderboard:updated') {
      state.leaderboard = payload;
      if (state.mode === 'customer' && !isUserTyping()) renderMain();
    }
  };

  for (const ev of [
    'order:created', 'order:updated',
    'waiter:created', 'waiter:updated',
    'bill:requested', 'bill:sent', 'bill:paid',
    'menu:updated', 'tables:updated', 'settings:updated',
    'cart:updated', 'leaderboard:updated', 'feedback:created'
  ]) {
    eventSource.addEventListener(ev, (e) => {
      try {
        const parsed = JSON.parse(e.data);
        handleLiveChange(ev, parsed.payload);
      } catch {}
    });
  }
}

const customerView = createCustomerView({
  getState: () => state,
  apiFetch,
  apiPost,
  toast,
  openModal,
  closeModal,
  refreshTableState,
  setReceiptId: (id) => { state.receiptId = id; },
});

const staffView = createStaffView({
  getState: () => state,
  apiFetch,
  toast,
  openModal,
  closeModal,
  refreshStaffData,
  refreshBootstrap,
  onSwitchLoginRole: (nextRole) => {
    state.mode = nextRole;
    if (state.staffScoped && state.restaurant) {
      window.history.replaceState({}, '', `/r/${encodeURIComponent(state.restaurant.slug)}/${nextRole}`);
    } else {
      window.history.replaceState({}, '', `/${nextRole}`);
    }
    renderTopbar();
    renderMain();
  },
  onSelectLoginRestaurant: async (restIdOrSlug, targetRole = null) => {
    state.tableToken = null;
    state.staffDash = null;
    state.ownerData = null;
    customerView.resetForContext();
    await refreshBootstrap(restIdOrSlug, null);
    if (targetRole) state.mode = targetRole;
    connectSse();
    await refreshStaffData();
    if (targetRole && state.restaurant) {
      window.history.replaceState({}, '', `/r/${encodeURIComponent(state.restaurant.slug)}/${targetRole}`);
    }
    renderTopbar();
    renderMain();
  },
});

async function openRegisterPage() {
  state.registeredResult = null;
  state.staffScoped = false;
  state.isQrGuest = false;
  navigateTo('/register', 'register');
}

async function openStaffLogin(role = 'owner', slug = null) {
  state.isQrGuest = false;
  state.tableToken = null;
  if (slug) {
    state.staffScoped = true;
    await refreshBootstrap(slug, null).catch(() => {});
    connectSse();
    await refreshStaffData();
    navigateTo(`/r/${encodeURIComponent(slug)}/${role}`, role);
  } else {
    state.staffScoped = false;
    state.restaurant = null;
    state.staffDash = null;
    state.ownerData = null;
    navigateTo(`/${role}`, role);
  }
}

function renderTopbar() {
  const el = document.getElementById('topbar');
  if (!el) return;
  const isStaffMode = ['counter', 'kitchen', 'waiter', 'owner'].includes(state.mode);
  document.body.classList.toggle('staff-dark', ['counter', 'kitchen', 'waiter'].includes(state.mode));
  const sess = state.restaurant ? state.staffSessions[state.restaurant.id] : null;
  const lang = getLang();
  const langBtn = `<button class="btn btn-sm btn-secondary" id="lang-toggle-btn" aria-label="Toggle language">${icon('globe', 15)} ${lang === 'en' ? 'বাংলা' : 'EN'}</button>`;

  if (state.mode === 'customer') {
    const rest = state.restaurant;
    el.innerHTML = `
      <div class="topbar-inner">
        <div class="brand" style="cursor:default;">
          <img src="${esc(restaurantHeroImage(rest))}" alt="${esc(rest?.name || '')}" style="width:36px;height:36px;border-radius:10px;object-fit:cover;" />
          <span>
            ${esc(rest?.name || 'Menu')}
            <span class="brand-sub">${esc(t('table'))} ${state.tableNumber}</span>
          </span>
        </div>
        <div class="topbar-actions">
          <span class="badge badge-accent">${icon('utensils', 14)} ${esc(t('table'))} ${state.tableNumber}</span>
          ${langBtn}
        </div>
      </div>
    `;
  } else if (state.mode === 'qr_error') {
    el.innerHTML = `
      <div class="topbar-inner">
        <div class="brand" style="cursor:default;">
          <span class="brand-mark">${icon('utensils', 20)}</span>
          <span>DinePulse<span class="brand-sub">Table Verification</span></span>
        </div>
      </div>
    `;
  } else if (state.mode === 'register') {
    el.innerHTML = `
      <div class="topbar-inner">
        <button class="brand" id="go-hub-brand">
          <span class="brand-mark">${icon('store', 20)}</span>
          <span>DinePulse<span class="brand-sub">Restaurant Registration</span></span>
        </button>
        <div class="topbar-actions">
          <button class="btn btn-sm btn-secondary" id="nav-go-home">Platform Home</button>
          <button class="btn btn-sm btn-primary" id="nav-staff-login">${icon('lock', 15)} ${esc(t('staffPortal'))}</button>
        </div>
      </div>
    `;
  } else if (isStaffMode) {
    const roleLabel = sess ? (sess.role === 'owner' ? 'Owner' : sess.role.charAt(0).toUpperCase() + sess.role.slice(1)) : '';
    const roleIco = sess ? (sess.role === 'kitchen' ? 'chef' : sess.role === 'waiter' ? 'bell' : sess.role) : '';
    const muted = localStorage.getItem('dinepulse_muted') === '1';
    el.innerHTML = `
      <div class="topbar-inner">
        <button class="brand" id="${state.staffScoped ? 'staff-brand-noop' : 'go-hub-brand'}" ${state.staffScoped ? 'style="cursor:default;"' : ''}>
          <span class="brand-mark">${icon('chef', 20)}</span>
          <span>DinePulse Staff<span class="brand-sub">${esc(state.restaurant?.name || 'Portal Login')}</span></span>
        </button>
        <div class="topbar-actions">
          ${sess ? `<span class="live-pill"><span class="live-dot"></span>${state.sseConnected ? 'Live' : 'Syncing'}</span>` : ''}
          ${sess ? `<span class="badge badge-accent">${icon(roleIco, 13)} ${esc(roleLabel)} Portal</span>` : ''}
          ${sess ? `<button class="btn btn-sm btn-secondary" id="sound-toggle-btn" aria-label="Toggle sound alerts">${icon(muted ? 'mute' : 'volume', 15)}</button>` : ''}
          ${!sess && !state.staffScoped ? `<button class="btn btn-sm btn-secondary" id="nav-register-rest">${icon('store', 14)} Register</button>` : ''}
          ${langBtn}
          ${sess ? `<button class="btn btn-sm btn-danger" id="staff-logout-btn" title="Sign out ${esc(sess.name)}">${icon('logout', 15)} Logout</button>` : ''}
        </div>
      </div>
    `;
  } else {
    el.innerHTML = `
      <div class="topbar-inner">
        <button class="brand" id="go-hub-brand">
          <span class="brand-mark">${icon('utensils', 20)}</span>
          <span>DinePulse<span class="brand-sub">${esc(t('brandTag'))}</span></span>
        </button>
        <div class="topbar-actions">
          ${langBtn}
          <button class="btn btn-sm btn-secondary" id="nav-register-rest">${icon('store', 15)} ${esc(t('registerRestaurant'))}</button>
          <button class="btn btn-sm btn-primary" id="nav-staff-login">${icon('lock', 15)} ${esc(t('staffPortal'))}</button>
        </div>
      </div>
    `;
  }

  el.querySelector('#go-hub-brand')?.addEventListener('click', () => switchMode('hub'));
  el.querySelector('#nav-go-home')?.addEventListener('click', () => switchMode('hub'));
  el.querySelector('#nav-register-rest')?.addEventListener('click', openRegisterPage);
  el.querySelector('#nav-staff-login')?.addEventListener('click', () => openStaffLogin('owner', null));
  el.querySelector('#lang-toggle-btn')?.addEventListener('click', () => {
    setLang(getLang() === 'en' ? 'bn' : 'en');
    renderTopbar();
    renderMain();
  });
  el.querySelector('#sound-toggle-btn')?.addEventListener('click', () => {
    const next = localStorage.getItem('dinepulse_muted') === '1' ? '0' : '1';
    localStorage.setItem('dinepulse_muted', next);
    renderTopbar();
  });
  el.querySelectorAll('[data-switch-mode]').forEach((b) => {
    b.addEventListener('click', () => switchMode(b.dataset.switchMode));
  });
  el.querySelector('#staff-logout-btn')?.addEventListener('click', async () => {
    if (!state.restaurant) return;
    const s = state.staffSessions[state.restaurant.id];
    await apiFetch('/api/staff/logout', { method: 'POST', headers: s?.token ? { 'x-staff-token': s.token } : {} }).catch(() => {});
    delete state.staffSessions[state.restaurant.id];
    state.staffDash = null;
    state.ownerData = null;
    toast('Signed out of staff session.', 'info');
    renderTopbar();
    renderMain();
  });
}

async function switchMode(nextMode, tableNum = null) {
  state.mode = nextMode;
  if (tableNum !== null) {
    state.tableNumber = tableNum;
    state.receiptId = null;
    customerView.resetForContext();
  }
  if (nextMode === 'customer') {
    await refreshTableState();
  } else if (['counter', 'kitchen', 'waiter', 'owner'].includes(nextMode)) {
    await refreshStaffData();
  } else if (nextMode === 'hub') {
    state.isQrGuest = false;
    state.staffScoped = false;
    state.tableToken = null;
    await loadRestaurants();
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }
  renderTopbar();
  renderMain();
}

function renderQrError() {
  return `
    <div class="card" style="max-width:480px;margin:48px auto;text-align:center;padding:30px 24px;">
      <div class="error-icon-wrap">${icon('alertTriangle', 34)}</div>
      <h2 style="margin:0 0 8px;">Invalid Table Access</h2>
      <p style="margin:0 0 10px;color:var(--text-muted);font-size:0.92rem;">
        ${esc(state.qrErrorMessage || 'This table link is missing a valid verification token or has been tampered with.')}
      </p>
      <p style="margin:0;color:var(--text-muted);font-size:0.84rem;">
        Please use the official link provided on your restaurant table, or ask a waiter for assistance.
      </p>
    </div>
  `;
}

function renderMain() {
  const main = document.getElementById('main-content');
  if (!main) return;

  if (state.mode === 'qr_error') {
    main.innerHTML = renderQrError();
    return;
  }

  if (state.mode === 'register') {
    main.innerHTML = renderRegisterPage(state.registeredResult);
    bindRegisterEvents(main, {
      apiPost,
      toast,
      getRegisteredResult: () => state.registeredResult,
      setRegisteredResult: (r) => { state.registeredResult = r; },
      onRegisteredOwnerSession: (res) => {
        state.restaurant = res.restaurant;
        state.staffSessions[res.restaurant.id] = { token: res.token, ...res.employee };
        connectSse();
      },
      rerender: () => { renderTopbar(); renderMain(); },
      navigateTo: (path, mode) => {
        navigateTo(path, mode);
        if (mode === 'hub') loadRestaurants().then(() => { renderTopbar(); renderMain(); }).catch(() => {});
      },
      loadRestaurants,
      selectStaffRestaurant: (slug, role) => openStaffLogin(role, slug),
    });
    return;
  }

  if (state.mode === 'hub') {
    main.innerHTML = renderHub(state);
    bindHubEvents(main, {
      state, refreshBootstrap, connectSse, renderTopbar, renderMain,
      switchMode, openRegisterPage, openStaffLogin, openModal, closeModal, customerView,
    });
    return;
  }

  const rerenderAll = () => {
    renderTopbar();
    renderMain();
  };

  if (state.mode === 'customer') {
    main.innerHTML = customerView.render();
    customerView.bindEvents(main, rerenderAll);
    return;
  }

  if (['counter', 'kitchen', 'waiter', 'owner'].includes(state.mode)) {
    main.innerHTML = staffView.render(state.mode);
    staffView.bindEvents(main, state.mode, rerenderAll);
  }
}

document.addEventListener('dinepulse:rerender', () => {
  renderTopbar();
  renderMain();
});

document.getElementById('modal-root')?.addEventListener('click', (e) => {
  if (e.target.id === 'modal-root') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

window.addEventListener('popstate', () => {
  init();
});

async function init() {
  try {
    const pathname = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('t');
    const tableParam = params.get('table');
    const modeParam = params.get('mode');

    // 1. Restaurant-scoped staff login: /r/:slug/(staff|owner|counter|kitchen|waiter)
    const restStaffMatch = pathname.match(/^\/r\/([^/]+)\/(staff|owner|counter|kitchen|waiter)\/?$/);
    if (restStaffMatch) {
      const slug = decodeURIComponent(restStaffMatch[1]);
      const rolePart = restStaffMatch[2];
      state.isQrGuest = false;
      state.staffScoped = true;
      state.tableToken = null;
      await refreshBootstrap(slug, null);
      connectSse();

      const meRes = await apiFetch('/api/staff/me').catch(() => null);
      if (meRes?.employee && meRes.employee.restaurantId === state.restaurant.id) {
        state.staffSessions[meRes.employee.restaurantId] = { token: '', ...meRes.employee };
        // Each logged-in profile stays strictly locked to its own portal
        state.mode = meRes.employee.role;
        if (rolePart !== 'staff' && rolePart !== meRes.employee.role) {
          window.history.replaceState({}, '', `/r/${encodeURIComponent(slug)}/${meRes.employee.role}`);
        }
      } else {
        state.mode = rolePart === 'staff' ? 'owner' : rolePart;
      }
      await refreshStaffData();
      renderTopbar();
      renderMain();
      return;
    }

    // 2. Strict Multi-Tenant Customer QR Route: /r/:slug?table=N&t=TOKEN
    const pathSlugMatch = pathname.match(/^\/r\/([^/]+)\/?$/);
    if (pathSlugMatch) {
      const slug = decodeURIComponent(pathSlugMatch[1]);
      state.isQrGuest = true;
      state.staffScoped = false;
      state.mode = 'customer';
      state.tableToken = tokenParam || null;
      state.tableNumber = tableParam ? Number.parseInt(tableParam, 10) : 0;

      if (!tableParam || !Number.isInteger(state.tableNumber) || state.tableNumber < 1 || !tokenParam) {
        state.qrErrorMessage = 'This link does not contain a valid signed restaurant table code.';
        state.mode = 'qr_error';
        renderTopbar();
        renderMain();
        return;
      }

      try {
        await refreshBootstrap(slug, state.tableNumber, { strictQr: true });
        connectSse();
      } catch (err) {
        state.qrErrorMessage = err.message || 'Unable to verify this table link.';
        state.mode = 'qr_error';
      }
      renderTopbar();
      renderMain();
      return;
    }

    // 3. Dedicated Restaurant Registration Route: /register
    if (pathname === '/register' || pathname === '/register/') {
      state.isQrGuest = false;
      state.staffScoped = false;
      state.mode = 'register';
      renderTopbar();
      renderMain();
      return;
    }

    // 4. Separate Staff Portal Routes: /staff, /staff/login, /owner, /counter, /kitchen, /waiter
    // Never fetch /api/restaurants here — staff sign in strictly via unique Username + PIN/Password
    const staffRouteMatch = pathname.match(/^\/(staff|owner|counter|kitchen|waiter)(?:\/login)?\/?$/);
    if (staffRouteMatch) {
      const rolePart = staffRouteMatch[1];
      state.isQrGuest = false;
      state.staffScoped = false;
      state.tableToken = null;

      const meRes = await apiFetch('/api/staff/me').catch(() => null);
      if (meRes?.employee && meRes?.restaurant) {
        state.staffSessions[meRes.employee.restaurantId] = { token: '', ...meRes.employee };
        state.restaurant = meRes.restaurant;
        await refreshBootstrap(meRes.restaurant.id, null).catch(() => {});
        connectSse();
        state.mode = meRes.employee.role;
        if (rolePart !== 'staff' && rolePart !== meRes.employee.role) {
          window.history.replaceState({}, '', `/r/${encodeURIComponent(meRes.restaurant.slug)}/${meRes.employee.role}`);
        }
        await refreshStaffData();
      } else {
        state.restaurant = null;
        state.mode = rolePart === 'staff' ? 'owner' : rolePart;
      }
      renderTopbar();
      renderMain();
      return;
    }

    // 5. General Platform Home (/) - simple overview only, no demo restaurants, no QR section
    state.isQrGuest = false;
    state.staffScoped = false;
    state.tableToken = null;
    state.mode = 'hub';
    renderTopbar();
    renderMain();
  } catch (err) {
    document.getElementById('main-content').innerHTML = `
      <div class="card" style="max-width:480px;margin:40px auto;text-align:center;">
        <div class="error-icon-wrap">${icon('alertTriangle', 34)}</div>
        <h2>Failed to load DinePulse</h2>
        <p style="color:var(--red);">${esc(err.message)}</p>
        <div style="margin-top:16px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
          <a class="btn btn-primary btn-sm" style="text-decoration:none;" href="/">Back to Platform Home</a>
          <a class="btn btn-secondary btn-sm" style="text-decoration:none;" href="/register">Register Restaurant</a>
        </div>
      </div>
    `;
  }
}

init();
