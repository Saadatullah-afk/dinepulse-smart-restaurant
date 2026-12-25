import { openDishEditor, fileToCompressedDataUrl } from './staff-owner.js?v=15';
import { esc } from './art.js';
import { icon } from './icons.js';

export function bindStaffEvents(ctx, container, role, rerender) {
  const {
    getState, hasAccess, apiFetch, staffPost, staffPatch, staffDelete,
    toast, openModal, closeModal, refreshStaffData, refreshBootstrap,
    setOwnerSubTab, setOwnerMenuCat, setOwnerOrderFilter, setOwnerWaiterFilter,
    setCounterTab, setCounterReport, getCounterReportDate, setCounterReportDate,
    onSwitchLoginRole, onSelectLoginRestaurant,
  } = ctx;
  const { restaurant, staffSessions, ownerData } = getState();

  const loadCounterReport = async (dateStr) => {
    const sess = restaurant?.id ? staffSessions[restaurant.id] : null;
    const headers = sess?.token ? { 'x-staff-token': sess.token } : {};
    const targetDate = dateStr || (getCounterReportDate ? getCounterReportDate() : new Date().toISOString().slice(0, 10));
    try {
      const data = await apiFetch(
        `/api/restaurants/${encodeURIComponent(restaurant.id)}/counter/report?date=${encodeURIComponent(targetDate)}`,
        { headers }
      );
      if (setCounterReport) setCounterReport(data);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  function openConfirm(title, message, onConfirm) {
    openModal(`
      <div class="modal-header">
        <h3 style="margin:0;">${esc(title)}</h3>
        <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
      </div>
      <p style="margin:0 0 16px;color:var(--text-muted);font-size:0.9rem;">${esc(message)}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button class="btn btn-secondary btn-sm" data-modal-close>Cancel</button>
        <button class="btn btn-danger btn-sm" id="confirm-modal-ok">Confirm</button>
      </div>
    `);
    const root = document.getElementById('modal-root');
    root.querySelectorAll('[data-modal-close]').forEach((x) => x.addEventListener('click', closeModal));
    root.querySelector('#confirm-modal-ok')?.addEventListener('click', async () => {
      closeModal();
      await onConfirm();
    });
  }

  container.querySelectorAll('[data-login-role-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      if (onSwitchLoginRole) onSwitchLoginRole(b.dataset.loginRoleTab);
    });
  });

  container.querySelector('#staff-rest-select')?.addEventListener('change', async (e) => {
    const restId = e.target.value;
    if (onSelectLoginRestaurant) await onSelectLoginRestaurant(restId);
  });

  container.querySelector('#login-go-register')?.addEventListener('click', () => {
    window.history.pushState({}, '', '/register');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  container.querySelector('#toggle-pin-pad')?.addEventListener('click', (e) => {
    const pad = container.querySelector('#login-pin-pad');
    if (!pad) return;
    const isHidden = pad.classList.toggle('hidden');
    e.currentTarget.textContent = isHidden ? 'Use PIN Keypad' : 'Hide PIN Keypad';
  });

  container.querySelectorAll('[data-pin-key]').forEach((b) => {
    b.addEventListener('click', () => {
      const inp = container.querySelector('#staff-pin-input');
      if (inp && inp.value.length < 64) inp.value += b.dataset.pinKey;
    });
  });
  container.querySelector('#pin-clear')?.addEventListener('click', () => {
    const inp = container.querySelector('#staff-pin-input');
    if (inp) inp.value = '';
  });
  container.querySelector('#pin-back')?.addEventListener('click', () => {
    const inp = container.querySelector('#staff-pin-input');
    if (inp) inp.value = inp.value.slice(0, -1);
  });

  container.querySelectorAll('[data-print-ticket], #owner-print-qr').forEach((b) => {
    b.addEventListener('click', () => window.print());
  });

  container.querySelector('#staff-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = container.querySelector('#staff-username-input')?.value.trim() || '';
    const password = container.querySelector('#staff-pin-input')?.value.trim() || '';
    const btn = container.querySelector('#staff-login-btn');
    if (!username) return toast('Please enter your username.', 'error');
    if (!password) return toast('Please enter your PIN or password.', 'error');
    if (btn) btn.disabled = true;
    try {
      const payload = { username, password };
      if (getState().staffScoped && restaurant?.id) payload.restaurantId = restaurant.id;
      const res = await apiFetch('/api/staff/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      staffSessions[res.employee.restaurantId] = { token: res.token, ...res.employee };
      if (onSelectLoginRestaurant && res.restaurant?.id) {
        await onSelectLoginRestaurant(res.restaurant.id, res.employee.role);
      } else {
        await refreshStaffData();
        rerender();
      }
      toast(`Signed in as ${res.employee.name} (${res.employee.role})`, 'success');
    } catch (err) {
      if (btn) btn.disabled = false;
      toast(err.message, 'error');
    }
  });

  if (!hasAccess(role)) return;

  container.querySelectorAll('[data-order-accept]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await staffPatch(`/api/restaurants/${restaurant.id}/orders/${b.dataset.orderAccept}/status`, { status: 'accepted' });
        await refreshStaffData();
        toast('Order accepted & routed to Kitchen Display!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-order-reject]').forEach((b) => {
    b.addEventListener('click', () => {
      const orderId = b.dataset.orderReject;
      openModal(`
        <div class="modal-header">
          <h3 style="margin:0;">Decline Order</h3>
          <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
        </div>
        <div class="form-group">
          <label class="form-label">Reason for customer</label>
          <input id="reject-reason-input" class="form-control" value="Ingredient temporarily out of stock" />
        </div>
        <button id="confirm-reject-btn" class="btn btn-danger" style="width:100%;">Confirm Decline</button>
      `);
      const root = document.getElementById('modal-root');
      root.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
      root.querySelector('#confirm-reject-btn')?.addEventListener('click', async () => {
        const reason = root.querySelector('#reject-reason-input')?.value || '';
        try {
          await staffPatch(`/api/restaurants/${restaurant.id}/orders/${orderId}/status`, { status: 'rejected', reason });
          closeModal();
          await refreshStaffData();
          toast('Order declined', 'success');
          rerender();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  });

  container.querySelectorAll('[data-send-bill]').forEach((b) => {
    b.addEventListener('click', async () => {
      const billId = b.dataset.sendBill;
      const discEl = container.querySelector(`#disc-${billId}`);
      const discountAmount = Math.max(0, Number(discEl?.value || 0) || 0);
      try {
        await staffPost(`/api/restaurants/${restaurant.id}/bills/${billId}/send`, { discountAmount });
        await refreshStaffData();
        toast('Digital bill sent to customer table!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-proactive-bill]').forEach((b) => {
    b.addEventListener('click', async () => {
      const tNum = b.dataset.proactiveBill;
      try {
        await staffPost(`/api/restaurants/${restaurant.id}/bills/create-for-table/${tNum}`, {});
        await refreshStaffData();
        toast(`Digital bill sent to Table ${tNum}!`, 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-mark-paid]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await staffPost(`/api/restaurants/${restaurant.id}/bills/${b.dataset.markPaid}/mark-paid`, { paymentMethod: 'cash' });
        await refreshStaffData();
        toast('Bill marked paid & digital receipt issued!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-kds-status]').forEach((b) => {
    b.addEventListener('click', async () => {
      const [orderId, status] = b.dataset.kdsStatus.split(':');
      try {
        await staffPatch(`/api/restaurants/${restaurant.id}/orders/${orderId}/status`, { status });
        await refreshStaffData();
        toast(`Order updated to ${status.toUpperCase()}`, 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-wreq-action]').forEach((b) => {
    b.addEventListener('click', async () => {
      const [reqId, status] = b.dataset.wreqAction.split(':');
      try {
        await staffPatch(`/api/restaurants/${restaurant.id}/waiter-requests/${reqId}`, { status });
        await refreshStaffData();
        toast(status === 'accepted' ? 'Accepted! Table notified you are on the way.' : 'Request marked resolved!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-waiter-serve]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await staffPatch(`/api/restaurants/${restaurant.id}/orders/${b.dataset.waiterServe}/status`, { status: 'completed' });
        await refreshStaffData();
        toast('Order marked served!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-owner-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      setOwnerSubTab(b.dataset.ownerTab);
      rerender();
    });
  });

  container.querySelectorAll('[data-counter-tab]').forEach((b) => {
    b.addEventListener('click', async () => {
      const nextTab = b.dataset.counterTab;
      if (setCounterTab) setCounterTab(nextTab);
      if (nextTab === 'report') {
        if (setCounterReport) setCounterReport(null);
        rerender();
        await loadCounterReport(getCounterReportDate ? getCounterReportDate() : undefined);
      }
      rerender();
    });
  });

  container.querySelector('#counter-report-date')?.addEventListener('change', async (e) => {
    const val = e.target.value;
    if (!val) return;
    if (setCounterReportDate) setCounterReportDate(val);
    if (setCounterReport) setCounterReport(null);
    rerender();
    await loadCounterReport(val);
    rerender();
  });

  container.querySelector('#counter-print-report')?.addEventListener('click', () => window.print());

  container.querySelectorAll('[data-owner-menu-cat]').forEach((b) => {
    b.addEventListener('click', () => {
      if (setOwnerMenuCat) setOwnerMenuCat(b.dataset.ownerMenuCat);
      rerender();
    });
  });

  container.querySelectorAll('[data-owner-order-filter]').forEach((b) => {
    b.addEventListener('click', () => {
      if (setOwnerOrderFilter) setOwnerOrderFilter(b.dataset.ownerOrderFilter);
      rerender();
    });
  });

  container.querySelectorAll('[data-owner-waiter-filter]').forEach((b) => {
    b.addEventListener('click', () => {
      if (setOwnerWaiterFilter) setOwnerWaiterFilter(b.dataset.ownerWaiterFilter);
      rerender();
    });
  });

  // Instant-save Quick Search Filters inside Owner -> Menu tab
  const menuQfInput = container.querySelector('#owner-menu-qf-input');
  const saveMenuQf = async (nextList) => {
    try {
      await staffPatch(`/api/restaurants/${restaurant.id}/settings`, { quickFilters: nextList });
      await Promise.all([refreshStaffData(), refreshBootstrap()]);
      toast('Quick search filters updated.', 'success');
      rerender();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  const addMenuQf = () => {
    const val = (menuQfInput?.value || '').trim().slice(0, 32);
    if (!val) return;
    const cur = Array.isArray(restaurant.quickFilters) ? [...restaurant.quickFilters] : ['Vegetarian', 'Spicy'];
    if (cur.some((x) => x.toLowerCase() === val.toLowerCase())) {
      return toast('That filter already exists.', 'info');
    }
    if (cur.length >= 16) return toast('Maximum 16 quick filters allowed.', 'error');
    cur.push(val);
    saveMenuQf(cur);
  };
  container.querySelector('#owner-menu-qf-add')?.addEventListener('click', addMenuQf);
  menuQfInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addMenuQf(); }
  });
  container.querySelectorAll('[data-menu-qf-remove]').forEach((rb) => {
    rb.addEventListener('click', () => {
      const cur = Array.isArray(restaurant.quickFilters) ? restaurant.quickFilters : ['Vegetarian', 'Spicy'];
      const next = cur.filter((x) => x.toLowerCase() !== rb.dataset.menuQfRemove.toLowerCase());
      saveMenuQf(next);
    });
  });

  container.querySelector('#owner-add-dish')?.addEventListener('click', () => openDishEditor(ctx, null));
  container.querySelectorAll('[data-edit-dish]').forEach((b) => {
    b.addEventListener('click', () => {
      const dish = ownerData?.menu.find((m) => m.id === b.dataset.editDish);
      if (dish) openDishEditor(ctx, dish);
    });
  });

  container.querySelectorAll('[data-toggle-avail]').forEach((b) => {
    b.addEventListener('click', async () => {
      const dish = ownerData?.menu.find((m) => m.id === b.dataset.toggleAvail);
      if (!dish) return;
      try {
        await staffPatch(`/api/restaurants/${restaurant.id}/menu/${dish.id}`, { available: !dish.available });
        await Promise.all([refreshStaffData(), refreshBootstrap()]);
        toast(`${dish.name} is now ${!dish.available ? 'In Stock' : 'Sold Out'}`, 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-copy-url]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copyUrl);
        toast('Link copied to clipboard.', 'success');
      } catch {
        toast('Unable to copy automatically.', 'info');
      }
    });
  });

  container.querySelectorAll('[data-del-dish]').forEach((b) => {
    b.addEventListener('click', () => {
      const dish = ownerData?.menu.find((m) => m.id === b.dataset.delDish);
      openConfirm('Delete Menu Item', `Are you sure you want to remove "${dish?.name || 'this dish'}" from the menu?`, async () => {
        try {
          await staffDelete(`/api/restaurants/${restaurant.id}/menu/${b.dataset.delDish}`);
          await Promise.all([refreshStaffData(), refreshBootstrap()]);
          toast('Dish deleted from menu', 'success');
          rerender();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  });

  container.querySelector('#owner-add-table')?.addEventListener('click', () => {
    openModal(`
      <div class="modal-header">
        <h3 style="margin:0;">Add Restaurant Table</h3>
        <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
      </div>
      <form id="add-table-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Table Number (auto if blank)</label>
            <input name="tableNumber" type="number" min="1" class="form-control" />
          </div>
          <div class="form-group">
            <label class="form-label">Capacity (seats)</label>
            <input name="capacity" type="number" min="1" max="30" class="form-control" value="4" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Table Label</label>
          <input name="label" class="form-control" />
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Create Table &amp; Generate QR</button>
      </form>
    `);
    const root = document.getElementById('modal-root');
    root.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
    root.querySelector('#add-table-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await staffPost(`/api/restaurants/${restaurant.id}/tables`, {
          tableNumber: fd.get('tableNumber') ? Number(fd.get('tableNumber')) : undefined,
          capacity: Number(fd.get('capacity') || 4),
          label: fd.get('label') || undefined,
        });
        closeModal();
        await Promise.all([refreshStaffData(), refreshBootstrap()]);
        toast('New table & QR code created!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-del-table]').forEach((b) => {
    b.addEventListener('click', () => {
      const tbl = ownerData?.tables.find((t) => t.id === b.dataset.delTable);
      openConfirm('Delete Table', `Are you sure you want to remove Table ${tbl?.tableNumber || ''}? Its QR code will stop working.`, async () => {
        try {
          await staffDelete(`/api/restaurants/${restaurant.id}/tables/${b.dataset.delTable}`);
          await Promise.all([refreshStaffData(), refreshBootstrap()]);
          toast('Table removed', 'success');
          rerender();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  });

  container.querySelector('#owner-add-emp')?.addEventListener('click', () => {
    openModal(`
      <div class="modal-header">
        <h3 style="margin:0;">Add Staff Member</h3>
        <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
      </div>
      <form id="add-emp-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Full Name</label>
            <input name="name" class="form-control" required />
          </div>
          <div class="form-group">
            <label class="form-label">Username (unique)</label>
            <input name="username" class="form-control" autocapitalize="none" required />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Role</label>
            <select name="role" class="form-control">
              <option value="waiter">Waiter</option>
              <option value="kitchen">Kitchen Staff</option>
              <option value="counter">Counter / Cashier</option>
              <option value="owner">Owner / Manager</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">PIN / Password (4-64 chars)</label>
            <input name="pin" type="password" minlength="4" maxlength="64" class="form-control" required />
          </div>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Create Employee Account</button>
      </form>
    `);
    const root = document.getElementById('modal-root');
    root.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
    root.querySelector('#add-emp-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await staffPost(`/api/restaurants/${restaurant.id}/employees`, {
          name: fd.get('name'),
          username: fd.get('username'),
          role: fd.get('role'),
          pin: fd.get('pin'),
        });
        closeModal();
        await refreshStaffData();
        toast('Employee added!', 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-toggle-duty]').forEach((b) => {
    b.addEventListener('click', async () => {
      const emp = ownerData?.employees.find((e) => e.id === b.dataset.toggleDuty);
      if (!emp) return;
      try {
        await staffPatch(`/api/restaurants/${restaurant.id}/employees/${emp.id}`, { onDuty: !emp.onDuty });
        await refreshStaffData();
        toast(`${emp.name} is now ${!emp.onDuty ? 'On Duty' : 'Off Duty'}`, 'success');
        rerender();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  container.querySelectorAll('[data-edit-emp]').forEach((b) => {
    b.addEventListener('click', () => {
      const emp = ownerData?.employees.find((e) => e.id === b.dataset.editEmp);
      if (!emp) return;
      openModal(`
        <div class="modal-header">
          <h3 style="margin:0;">Edit Staff Account</h3>
          <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
        </div>
        <form id="edit-emp-form">
          <div class="form-group">
            <label class="form-label">Full Name</label>
            <input name="name" class="form-control" value="${esc(emp.name)}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Username</label>
            <input name="username" class="form-control" value="${esc(emp.username || '')}" autocapitalize="none" required />
          </div>
          <div class="form-group">
            <label class="form-label">New PIN / Password (leave blank to keep current)</label>
            <input name="pin" type="password" minlength="4" maxlength="64" class="form-control" />
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Save Changes</button>
        </form>
      `);
      const root = document.getElementById('modal-root');
      root.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
      root.querySelector('#edit-emp-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = { name: fd.get('name'), username: fd.get('username') };
        const pinVal = String(fd.get('pin') || '').trim();
        if (pinVal) body.pin = pinVal;
        try {
          await staffPatch(`/api/restaurants/${restaurant.id}/employees/${emp.id}`, body);
          closeModal();
          await refreshStaffData();
          toast('Staff account updated.', 'success');
          rerender();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  });

  container.querySelectorAll('[data-del-emp]').forEach((b) => {
    b.addEventListener('click', () => {
      const emp = ownerData?.employees.find((e) => e.id === b.dataset.delEmp);
      openConfirm('Remove Employee', `Are you sure you want to remove "${emp?.name || 'this staff member'}"?`, async () => {
        try {
          await staffDelete(`/api/restaurants/${restaurant.id}/employees/${b.dataset.delEmp}`);
          await refreshStaffData();
          toast('Employee removed', 'success');
          rerender();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  });

  const heroFileInput = container.querySelector('#owner-hero-file');
  const heroHidden = container.querySelector('#owner-hero-image-val');
  const heroPreview = container.querySelector('#owner-hero-preview');
  const heroStatus = container.querySelector('#owner-hero-status');
  const heroClear = container.querySelector('#owner-hero-clear');

  heroFileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (heroStatus) heroStatus.textContent = 'Uploading banner...';
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1400, 0.84);
      const uploaded = await staffPost(`/api/restaurants/${restaurant.id}/menu/upload-image`, { dataUrl });
      if (heroHidden) heroHidden.value = uploaded.imageUrl;
      if (heroPreview) heroPreview.innerHTML = `<img src="${esc(uploaded.imageUrl)}" alt="Banner preview" />`;
      heroClear?.classList.remove('hidden');
      if (heroStatus) heroStatus.textContent = 'Banner uploaded. Click Save Settings to apply.';
      toast('Banner photo uploaded.', 'success');
    } catch (err) {
      if (heroStatus) heroStatus.textContent = err.message;
      toast(err.message, 'error');
    } finally {
      heroFileInput.value = '';
    }
  });

  heroClear?.addEventListener('click', () => {
    if (heroHidden) heroHidden.value = '';
    if (heroPreview) heroPreview.innerHTML = `<span class="photo-placeholder">${icon('store', 24)}<small>Default banner</small></span>`;
    heroClear?.classList.add('hidden');
    if (heroStatus) heroStatus.textContent = 'Banner reset. Click Save Settings to apply.';
  });

  const bqrFileInput = container.querySelector('#owner-bqr-file');
  const bqrHidden = container.querySelector('#owner-bqr-val');
  const bqrPreview = container.querySelector('#owner-bqr-preview');
  const bqrStatus = container.querySelector('#owner-bqr-status');
  const bqrClear = container.querySelector('#owner-bqr-clear');

  bqrFileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (bqrStatus) bqrStatus.textContent = 'Uploading Bangla QR...';
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1200, 0.92);
      const uploaded = await staffPost(`/api/restaurants/${restaurant.id}/menu/upload-image`, { dataUrl });
      if (bqrHidden) bqrHidden.value = uploaded.imageUrl;
      if (bqrPreview) bqrPreview.innerHTML = `<img src="${esc(uploaded.imageUrl)}" alt="Bangla QR preview" style="object-fit:contain;background:#fff;" />`;
      bqrClear?.classList.remove('hidden');
      if (bqrStatus) bqrStatus.textContent = 'Bangla QR uploaded. Click Save Settings to apply.';
      toast('Bangla QR uploaded.', 'success');
    } catch (err) {
      if (bqrStatus) bqrStatus.textContent = err.message;
      toast(err.message, 'error');
    } finally {
      bqrFileInput.value = '';
    }
  });

  bqrClear?.addEventListener('click', () => {
    if (bqrHidden) bqrHidden.value = '';
    if (bqrPreview) bqrPreview.innerHTML = `<span class="photo-placeholder">${icon('card', 22)}<small>No Bangla QR</small></span>`;
    bqrClear?.classList.add('hidden');
    if (bqrStatus) bqrStatus.textContent = 'Bangla QR removed. Click Save Settings to apply.';
  });

  const qfJsonEl = container.querySelector('#owner-qf-json');
  const qfListEl = container.querySelector('#owner-qf-list');
  const qfInputEl = container.querySelector('#owner-qf-input');
  const qfAddBtn = container.querySelector('#owner-qf-add');

  const getQfList = () => {
    try { return JSON.parse(qfJsonEl?.value || '[]'); } catch { return []; }
  };
  const syncQfUi = (list) => {
    if (qfJsonEl) qfJsonEl.value = JSON.stringify(list);
    if (!qfListEl) return;
    qfListEl.innerHTML = list.map((f) => `
      <span class="badge badge-accent qf-chip">
        ${esc(f)}
        <button type="button" class="qf-remove-btn" data-qf-remove="${esc(f)}" aria-label="Remove ${esc(f)}">${icon('x', 12)}</button>
      </span>
    `).join('');
    qfListEl.querySelectorAll('[data-qf-remove]').forEach((rb) => {
      rb.addEventListener('click', () => {
        const next = getQfList().filter((x) => x.toLowerCase() !== rb.dataset.qfRemove.toLowerCase());
        syncQfUi(next);
      });
    });
  };
  qfListEl?.querySelectorAll('[data-qf-remove]').forEach((rb) => {
    rb.addEventListener('click', () => {
      const next = getQfList().filter((x) => x.toLowerCase() !== rb.dataset.qfRemove.toLowerCase());
      syncQfUi(next);
    });
  });
  const addQfFromInput = () => {
    const val = (qfInputEl?.value || '').trim().slice(0, 32);
    if (!val) return;
    const list = getQfList();
    if (list.some((x) => x.toLowerCase() === val.toLowerCase())) {
      return toast('That filter already exists.', 'info');
    }
    if (list.length >= 16) return toast('Maximum 16 quick filters allowed.', 'error');
    list.push(val);
    if (qfInputEl) qfInputEl.value = '';
    syncQfUi(list);
  };
  qfAddBtn?.addEventListener('click', addQfFromInput);
  qfInputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addQfFromInput(); }
  });

  container.querySelector('#owner-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await staffPatch(`/api/restaurants/${restaurant.id}/settings`, {
        name: fd.get('name'),
        tagline: fd.get('tagline'),
        cuisine: fd.get('cuisine'),
        currency: fd.get('currency'),
        vatRate: Number(fd.get('vatRate')),
        serviceChargeRate: Number(fd.get('serviceChargeRate')),
        address: fd.get('address') || '',
        phone: fd.get('phone') || '',
        heroImage: fd.get('heroImage') || '',
        banglaQrImage: fd.get('banglaQrImage') ?? '',
        quickFilters: getQfList(),
        accentColor: fd.get('accentColor'),
      });
      await Promise.all([refreshStaffData(), refreshBootstrap()]);
      toast('Restaurant settings updated!', 'success');
      rerender();
    } catch (err) { toast(err.message, 'error'); }
  });
}
