import { renderLoginGate, renderCounter } from './staff-counter.js?v=15';
import { renderKitchen, renderWaiter } from './staff-floor.js';
import { renderOwner } from './staff-owner.js?v=15';
import { bindStaffEvents } from './staff-events.js?v=15';

export function createStaffView({
  getState,
  apiFetch,
  toast,
  openModal,
  closeModal,
  refreshStaffData,
  refreshBootstrap,
  onSwitchLoginRole,
  onSelectLoginRestaurant,
}) {
  let ownerSubTab = 'analytics';
  let ownerMenuCat = 'All';
  let ownerOrderFilter = 'all';
  let ownerWaiterFilter = 'all';
  let counterTab = 'live';
  let counterReport = null;
  let counterReportDate = new Date().toISOString().slice(0, 10);

  function currentSession() {
    const { restaurant, staffSessions } = getState();
    if (!restaurant?.id) return null;
    return staffSessions[restaurant.id] || null;
  }

  function hasAccess(requiredRole) {
    const sess = currentSession();
    if (!sess) return false;
    return sess.role === requiredRole;
  }

  function authHeaders() {
    const sess = currentSession();
    return sess?.token ? { 'x-staff-token': sess.token } : {};
  }

  async function staffPost(url, body) {
    return apiFetch(url, { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
  }

  async function staffPatch(url, body) {
    return apiFetch(url, { method: 'PATCH', headers: authHeaders(), body: JSON.stringify(body) });
  }

  async function staffDelete(url) {
    return apiFetch(url, { method: 'DELETE', headers: authHeaders() });
  }

  const ctx = {
    getState,
    hasAccess,
    apiFetch,
    staffPost,
    staffPatch,
    staffDelete,
    toast,
    openModal,
    closeModal,
    refreshStaffData,
    refreshBootstrap,
    onSwitchLoginRole,
    onSelectLoginRestaurant,
    getOwnerSubTab: () => ownerSubTab,
    setOwnerSubTab: (t) => { ownerSubTab = t; },
    getOwnerMenuCat: () => ownerMenuCat,
    setOwnerMenuCat: (c) => { ownerMenuCat = c; },
    getOwnerOrderFilter: () => ownerOrderFilter,
    setOwnerOrderFilter: (f) => { ownerOrderFilter = f; },
    getOwnerWaiterFilter: () => ownerWaiterFilter,
    setOwnerWaiterFilter: (f) => { ownerWaiterFilter = f; },
    getCounterTab: () => counterTab,
    setCounterTab: (t) => { counterTab = t; },
    getCounterReport: () => counterReport,
    setCounterReport: (r) => { counterReport = r; },
    getCounterReportDate: () => counterReportDate,
    setCounterReportDate: (d) => { counterReportDate = d; },
  };

  function render(role) {
    if (!hasAccess(role)) return renderLoginGate(ctx, role);
    if (role === 'counter') return renderCounter(ctx);
    if (role === 'kitchen') return renderKitchen(ctx);
    if (role === 'waiter') return renderWaiter(ctx);
    return renderOwner(ctx);
  }

  function bindEvents(container, role, rerender) {
    bindStaffEvents(ctx, container, role, rerender);
  }

  return { render, bindEvents };
}
