import { esc, fmtMoney, dishPhotoHtml, dishPhotoUrl } from './art.js';
import { icon } from './icons.js';

let activeCartListener = null;

export function openDishModal(ctx, item) {
  const { getState, openModal, closeModal, apiPost, toast, cs, setSharedCart, setGuestName } = ctx;
  const { restaurant, tableNumber } = getState();
  const sizes = Array.isArray(item.customizations?.sizes) ? item.customizations.sizes : [];
  const spices = Array.isArray(item.customizations?.spices) ? item.customizations.spices : [];
  const addons = Array.isArray(item.customizations?.addons) ? item.customizations.addons : [];
  const catLower = String(item.category || '').toLowerCase();
  const isDrink = catLower.includes('drink') || catLower.includes('mocktail') || catLower.includes('juice') || catLower.includes('shake') || catLower.includes('beverage') || catLower.includes('tea') || catLower.includes('coffee') || catLower.includes('smoothie');
  const isDessert = catLower.includes('dessert') || catLower.includes('sweet') || catLower.includes('cake') || catLower.includes('ice cream');
  const prefHeading = isDrink ? 'Ice / Sweetness Preference' : isDessert ? 'Sweetness Preference' : 'Spice / Taste Preference';

  let chosenSize = sizes[0] || { name: 'Regular', delta: 0 };
  let chosenSpice = spices[0] || 'Standard';
  const chosenAddons = new Set();
  let qty = 1;
  let itemNote = '';

  const computePrice = () => {
    let addonSum = 0;
    for (const a of addons) {
      if (chosenAddons.has(a.name)) addonSum += Number(a.price || 0);
    }
    return (item.price + Number(chosenSize.delta || 0) + addonSum) * qty;
  };

  const updateModalUi = () => {
    const root = document.getElementById('modal-root');
    root.querySelectorAll('[data-pick-size]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pickSize === chosenSize.name);
    });
    root.querySelectorAll('[data-pick-spice]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pickSpice === chosenSpice);
    });
    const qtyEl = root.querySelector('#modal-qty-val');
    if (qtyEl) qtyEl.textContent = String(qty);
    const addBtn = root.querySelector('#modal-add-cart');
    if (addBtn) addBtn.textContent = `Add to Table Cart - ${fmtMoney(restaurant.currency, computePrice())}`;
  };

  openModal(`
    <div class="modal-header">
      <div>
        <h3 style="margin:0;">${esc(item.name)}</h3>
        <span style="color:var(--text-muted);font-size:0.84rem;">${esc(item.category)} - ${icon('clock', 13)} ${item.prepTimeMins} mins</span>
      </div>
      <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
    </div>

    <div style="display:flex;gap:12px;align-items:center;background:var(--surface-alt);padding:10px 12px;border-radius:14px;margin-bottom:12px;">
      <div style="width:76px;height:62px;border-radius:10px;overflow:hidden;flex-shrink:0;">${dishPhotoHtml(item)}</div>
      <p style="margin:0;font-size:0.85rem;color:var(--text-muted);">${esc(item.description)}</p>
    </div>

    ${sizes.length ? `
    <div class="form-group">
      <label class="form-label">Portion Size</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${sizes.map((s) => `
          <button type="button" class="cat-pill ${chosenSize.name === s.name ? 'active' : ''}" data-pick-size="${esc(s.name)}">
            ${esc(s.name)} ${s.delta > 0 ? `(+${fmtMoney(restaurant.currency, s.delta)})` : ''}
          </button>
        `).join('')}
      </div>
    </div>
    ` : ''}

    ${spices.length ? `
    <div class="form-group">
      <label class="form-label">${esc(prefHeading)}</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${spices.map((sp) => `
          <button type="button" class="cat-pill ${chosenSpice === sp ? 'active' : ''}" data-pick-spice="${esc(sp)}">
            ${esc(sp)}
          </button>
        `).join('')}
      </div>
    </div>
    ` : ''}

    ${addons.length ? `
      <div class="form-group">
        <label class="form-label">Optional Add-ons</label>
        <div style="display:grid;gap:6px;">
          ${addons.map((a) => `
            <label style="display:flex;justify-content:space-between;align-items:center;padding:7px 12px;border:1px solid var(--border);border-radius:10px;cursor:pointer;">
              <span><input type="checkbox" data-pick-addon="${esc(a.name)}" ${chosenAddons.has(a.name) ? 'checked' : ''} /> ${esc(a.name)}</span>
              <strong>+${fmtMoney(restaurant.currency, a.price)}</strong>
            </label>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="form-row">
      <div class="form-group" style="margin-bottom:4px;">
        <label class="form-label">Your Name (so friends see who added this)</label>
        <input id="modal-guest-name" class="form-control" value="${esc(cs.customerName)}" />
      </div>
      <div class="form-group" style="margin-bottom:4px;">
        <label class="form-label">Special Kitchen Note (optional)</label>
        <input id="modal-item-note" class="form-control" value="${esc(itemNote)}" />
      </div>
    </div>

    <div class="modal-sticky-footer">
      <div style="display:flex;align-items:center;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm" id="modal-qty-dec">-</button>
        <strong id="modal-qty-val" style="min-width:24px;text-align:center;">${qty}</strong>
        <button type="button" class="btn btn-secondary btn-sm" id="modal-qty-inc">+</button>
      </div>
      <button type="button" class="btn btn-primary btn-lg" id="modal-add-cart">
        Add to Table Cart - ${fmtMoney(restaurant.currency, computePrice())}
      </button>
    </div>
  `);

  const root = document.getElementById('modal-root');
  root.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
  root.querySelectorAll('[data-pick-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      chosenSize = sizes.find((s) => s.name === btn.dataset.pickSize) || sizes[0];
      updateModalUi();
    });
  });
  root.querySelectorAll('[data-pick-spice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      chosenSpice = btn.dataset.pickSpice;
      updateModalUi();
    });
  });
  root.querySelectorAll('[data-pick-addon]').forEach((chk) => {
    chk.addEventListener('change', () => {
      if (chk.checked) chosenAddons.add(chk.dataset.pickAddon);
      else chosenAddons.delete(chk.dataset.pickAddon);
      updateModalUi();
    });
  });
  root.querySelector('#modal-guest-name')?.addEventListener('input', (e) => { setGuestName(e.target.value); });
  root.querySelector('#modal-item-note')?.addEventListener('input', (e) => { itemNote = e.target.value; });
  root.querySelector('#modal-qty-dec')?.addEventListener('click', () => { if (qty > 1) { qty -= 1; updateModalUi(); } });
  root.querySelector('#modal-qty-inc')?.addEventListener('click', () => { if (qty < 25) { qty += 1; updateModalUi(); } });
  root.querySelector('#modal-add-cart')?.addEventListener('click', async () => {
    const addBtn = root.querySelector('#modal-add-cart');
    if (addBtn) addBtn.disabled = true;
    try {
      const res = await apiPost(`/api/restaurants/${encodeURIComponent(restaurant.id)}/tables/${tableNumber}/cart/items`, {
        menuItemId: item.id,
        quantity: qty,
        selectedSize: chosenSize.name,
        selectedSpice: chosenSpice,
        addons: [...chosenAddons],
        notes: itemNote.trim(),
        addedBy: cs.customerName.trim() || 'Table Guest',
      });
      if (res.cart) setSharedCart(res.cart);
      closeModal();
      toast(`Added ${qty}x ${item.name} to Table ${tableNumber} shared cart.`, 'success');
      document.dispatchEvent(new CustomEvent('dinepulse:rerender'));
    } catch (err) {
      if (addBtn) addBtn.disabled = false;
      toast(err.message, 'error');
    }
  });
}

export function openCartModal(ctx) {
  const { getState, openModal, closeModal, toast, apiFetch, apiPost, refreshTableState, cs, sharedCart, setSharedCart, setGuestName, quickAddItem } = ctx;
  const { restaurant, tableNumber, menu } = getState();

  const cleanupListener = () => {
    if (activeCartListener) {
      document.removeEventListener('dinepulse:cart-updated', activeCartListener);
      activeCartListener = null;
    }
  };
  cleanupListener();

  const renderCart = () => {
    const cartObj = sharedCart();
    const items = cartObj.items || [];
    const sub = Number(cartObj.subtotal || 0);
    const vat = (sub * restaurant.vatRate) / 100;
    const svc = (sub * restaurant.serviceChargeRate) / 100;
    const est = sub + vat + svc;
    const hasUnavailable = items.some((c) => !c.available);
    const contributors = [...new Set(items.map((c) => c.addedBy).filter(Boolean))];

    openModal(`
      <div class="modal-header">
        <div>
          <h3 style="margin:0;">${icon('users', 18)} Table ${tableNumber} Shared Cart</h3>
          <small style="color:var(--text-muted);">Everyone seated at Table ${tableNumber} adds dishes to this same cart live.</small>
        </div>
        <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
      </div>

      ${contributors.length > 0 ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
          ${contributors.map((name) => `<span class="badge badge-blue">${icon('user', 12)} ${esc(name)}</span>`).join('')}
        </div>
      ` : ''}

      ${items.length === 0 ? `<p style="color:var(--text-muted);text-align:center;padding:24px 0;">The shared table cart is empty. Everyone at Table ${tableNumber} can pick dishes from the menu.</p>` : `
        <div style="display:grid;gap:10px;margin-bottom:14px;">
          ${items.map((c) => {
            const unavailable = !c.available;
            return `
              <div style="padding:10px 12px;border:1px solid ${unavailable ? 'var(--red)' : 'var(--border)'};border-radius:12px;background:${unavailable ? 'var(--red-soft)' : 'var(--surface-alt)'};">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                  <div>
                    <strong>${esc(c.name)}</strong>
                    <span class="badge badge-neutral" style="margin-left:6px;font-size:0.68rem;">${esc(c.addedBy || 'Table Guest')}</span>
                    <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">
                      ${esc(c.sizeName)} - ${esc(c.spice)}
                      ${c.addons?.length ? ` - +${esc(c.addons.join(', '))}` : ''}
                      ${c.notes ? ` - Note: "${esc(c.notes)}"` : ''}
                    </div>
                    ${unavailable ? `<span class="badge badge-red" style="margin-top:4px;">Item became unavailable - please remove</span>` : ''}
                  </div>
                  <strong>${fmtMoney(restaurant.currency, c.lineTotal)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
                  <div style="display:flex;align-items:center;gap:6px;">
                    <button class="btn btn-secondary btn-sm" data-cart-dec="${esc(c.id)}" data-cur-qty="${c.qty}">-</button>
                    <strong>${c.qty}</strong>
                    <button class="btn btn-secondary btn-sm" data-cart-inc="${esc(c.id)}" data-cur-qty="${c.qty}">+</button>
                  </div>
                  <button class="btn btn-danger btn-sm" data-cart-rm="${esc(c.id)}">Remove</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Your Name (for new items)</label>
            <input id="cart-customer-name" class="form-control" value="${esc(cs.customerName)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Group Order Kitchen Note</label>
            <input id="cart-order-notes" class="form-control" value="${esc(cs.orderNotes)}" />
          </div>
        </div>

        <div style="padding:12px;border-radius:12px;background:var(--bg-soft);margin-bottom:12px;">
          <div class="bill-row"><span>Shared Cart Subtotal</span><span>${fmtMoney(restaurant.currency, sub)}</span></div>
          <div class="bill-row" style="color:var(--text-muted);font-size:0.84rem;"><span>Est. VAT (${restaurant.vatRate}%) + Service (${restaurant.serviceChargeRate}%)</span><span>${fmtMoney(restaurant.currency, vat + svc)}</span></div>
          <div class="bill-row total"><span>Estimated Total</span><span>${fmtMoney(restaurant.currency, est)}</span></div>
        </div>

        ${(() => {
          const inCartIds = new Set(items.map((c) => c.menuItemId));
          const upsells = menu
            .filter((m) => m.available && !inCartIds.has(m.id) && ['Drinks', 'Starters', 'Desserts'].includes(m.category))
            .slice(0, 2);
          if (!upsells.length) return '';
          return `
            <div style="margin-bottom:12px;">
              <div style="font-size:0.8rem;font-weight:800;color:var(--text-muted);margin-bottom:6px;">${icon('sparkles', 14)} Pair with your table order</div>
              <div class="upsell-strip">
                ${upsells.map((u) => `
                  <div class="upsell-card">
                    <img class="upsell-thumb" src="${esc(dishPhotoUrl(u))}" alt="${esc(u.name)}" />
                    <div style="flex:1;min-width:0;">
                      <div style="font-size:0.8rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(u.name)}</div>
                      <div style="font-size:0.78rem;color:var(--accent-dark);font-weight:800;">${fmtMoney(restaurant.currency, u.price)}</div>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm" data-cart-upsell="${esc(u.id)}">+ Add</button>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        })()}

        <button id="submit-order-btn" class="btn btn-primary btn-lg" style="width:100%;" ${hasUnavailable ? 'disabled' : ''}>
          ${icon('send', 16)} ${hasUnavailable ? 'Remove unavailable items to continue' : `Send Table ${tableNumber} Order to Counter`}
        </button>
      `}
    `);

    const root = document.getElementById('modal-root');
    root.querySelector('[data-modal-close]')?.addEventListener('click', () => { cleanupListener(); closeModal(); });
    root.querySelector('#cart-customer-name')?.addEventListener('input', (e) => { setGuestName(e.target.value); });
    root.querySelector('#cart-order-notes')?.addEventListener('input', (e) => { cs.orderNotes = e.target.value; });

    const updateQty = async (id, nextQty) => {
      try {
        const res = await apiFetch(`/api/restaurants/${encodeURIComponent(restaurant.id)}/tables/${tableNumber}/cart/items/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ quantity: nextQty }),
        });
        if (res.cart) setSharedCart(res.cart);
        renderCart();
        document.dispatchEvent(new CustomEvent('dinepulse:rerender'));
      } catch (err) { toast(err.message, 'error'); }
    };

    root.querySelectorAll('[data-cart-dec]').forEach((b) => {
      b.addEventListener('click', () => updateQty(b.dataset.cartDec, Number(b.dataset.curQty) - 1));
    });
    root.querySelectorAll('[data-cart-inc]').forEach((b) => {
      b.addEventListener('click', () => {
        const cur = Number(b.dataset.curQty);
        if (cur < 50) updateQty(b.dataset.cartInc, cur + 1);
      });
    });
    root.querySelectorAll('[data-cart-rm]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          const res = await apiFetch(`/api/restaurants/${encodeURIComponent(restaurant.id)}/tables/${tableNumber}/cart/items/${encodeURIComponent(b.dataset.cartRm)}`, {
            method: 'DELETE',
          });
          if (res.cart) setSharedCart(res.cart);
          renderCart();
          document.dispatchEvent(new CustomEvent('dinepulse:rerender'));
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    root.querySelectorAll('[data-cart-upsell]').forEach((b) => {
      b.addEventListener('click', async () => {
        const upItem = menu.find((m) => m.id === b.dataset.cartUpsell);
        if (upItem) {
          await quickAddItem(upItem);
          renderCart();
          document.dispatchEvent(new CustomEvent('dinepulse:rerender'));
        }
      });
    });

    root.querySelector('#submit-order-btn')?.addEventListener('click', async () => {
      const btn = root.querySelector('#submit-order-btn');
      btn.disabled = true;
      btn.textContent = 'Submitting Group Order...';
      try {
        await apiPost(`/api/restaurants/${encodeURIComponent(restaurant.id)}/tables/${tableNumber}/orders`, {
          fromSharedCart: true,
          customerName: cs.customerName.trim() || `Table ${tableNumber} Group`,
          notes: cs.orderNotes,
        });
        cs.orderNotes = '';
        cleanupListener();
        closeModal();
        cs.activeTab = 'orders';
        await refreshTableState();
        toast(`Table ${tableNumber} group order sent to counter.`, 'success');
        document.dispatchEvent(new CustomEvent('dinepulse:rerender'));
      } catch (err) {
        btn.disabled = false;
        btn.innerHTML = `${icon('send', 16)} Send Table ${tableNumber} Order to Counter`;
        toast(err.message, 'error');
      }
    });
  };

  activeCartListener = () => {
    const modal = document.getElementById('modal-root');
    if (!modal || modal.classList.contains('hidden')) {
      cleanupListener();
      return;
    }
    const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (!isTyping) renderCart();
  };
  document.addEventListener('dinepulse:cart-updated', activeCartListener);

  renderCart();
}
