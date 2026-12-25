import { esc } from './art.js';
import { icon } from './icons.js';
import { fileToCompressedDataUrl } from './staff-owner.js?v=15';

export function renderRegisterPage(registeredResult = null) {
  if (registeredResult) {
    const { restaurant, defaultPins, usernames, tables, accessLinks } = registeredResult;
    const u = usernames || {
      owner: `${restaurant.slug}.owner`,
      counter: `${restaurant.slug}.counter`,
      kitchen: `${restaurant.slug}.kitchen`,
      waiter: `${restaurant.slug}.waiter`,
    };
    const links = [
      ['Owner Portal', accessLinks.ownerLoginUrl, u.owner, defaultPins.owner, 'owner'],
      ['Counter & Billing', accessLinks.counterLoginUrl, u.counter, defaultPins.counter, 'counter'],
      ['Kitchen Display (KDS)', accessLinks.kitchenLoginUrl, u.kitchen, defaultPins.kitchen, 'kitchen'],
      ['Waiter Desk', accessLinks.waiterLoginUrl, u.waiter, defaultPins.waiter, 'waiter'],
    ];

    return `
      <section class="card" style="max-width:920px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
          <div>
            <span class="badge badge-green" style="margin-bottom:8px;">${icon('checkCircle', 14)} Restaurant Registered</span>
            <h1 style="margin:0;font-size:1.55rem;">${esc(restaurant.name)} is Live</h1>
            <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.9rem;">
              Tenant Code: <code>${esc(restaurant.slug)}</code> - Fully isolated menu, tables, staff accounts, and signed QR codes.
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="reg-open-owner">${icon('owner', 15)} Go to Owner Dashboard</button>
          </div>
        </div>

        <div class="card" style="background:var(--surface-alt);margin-bottom:18px;">
          <h3 style="margin:0 0 8px;font-size:1.05rem;">${icon('lock', 17)} Separate Staff &amp; Management Login Links</h3>
          <p style="margin:0 0 12px;color:var(--text-muted);font-size:0.84rem;">
            Share these dedicated login URLs with your team. Customers never use these links.
          </p>
          <div style="display:grid;gap:10px;">
            ${links.map(([label, url, uname, pin, ico]) => `
              <div class="access-link-row">
                <div style="min-width:0;">
                  <strong>${icon(ico, 15)} ${esc(label)}</strong>
                  <div class="access-url">${esc(url)}</div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="badge badge-blue">${icon('user', 12)} <code>${esc(uname)}</code></span>
                  <span class="badge badge-neutral">${icon('key', 12)} <code>${esc(pin)}</code></span>
                  <button type="button" class="btn btn-secondary btn-sm" data-copy-text="${esc(url)}">${icon('copy', 14)} Copy</button>
                  <a class="btn btn-primary btn-sm" style="text-decoration:none;" href="${esc(url)}">Open</a>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card" style="background:var(--surface-alt);">
          <h3 style="margin:0 0 6px;font-size:1.05rem;">${icon('utensils', 17)} Designated Table Links (${tables.length} Tables)</h3>
          <p style="margin:0 0 12px;color:var(--text-muted);font-size:0.84rem;">
            Each table link opens only <strong>${esc(restaurant.name)}</strong> at that exact table. You can also print table sheets anytime from your Owner Dashboard under <strong>Tables &amp; QR</strong>.
          </p>
          <div style="display:grid;gap:8px;">
            ${tables.map((tRow) => `
              <div class="access-link-row">
                <div style="min-width:0;">
                  <strong>Table ${tRow.tableNumber}</strong>
                  <div class="access-url">${esc(tRow.signedUrl)}</div>
                </div>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-secondary btn-sm" data-copy-text="${esc(tRow.signedUrl)}">${icon('copy', 13)} Copy</button>
                  <a class="btn btn-primary btn-sm" style="text-decoration:none;" href="${esc(tRow.signedUrl)}" target="_blank" rel="noopener">Open</a>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary" id="reg-register-another">${icon('plus', 15)} Register Another Restaurant</button>
          <button type="button" class="btn btn-secondary" id="reg-back-home">Back to Platform Home</button>
        </div>
      </section>
    `;
  }

  return `
    <section class="register-shell">
      <div class="card register-intro">
        <span class="badge badge-accent" style="margin-bottom:10px;">${icon('store', 14)} Multi-Tenant Onboarding</span>
        <h1 style="margin:0 0 10px;font-size:1.75rem;line-height:1.18;">Register Your Restaurant on DinePulse</h1>
        <p style="margin:0 0 18px;color:var(--text-muted);font-size:0.92rem;">
          Create a dedicated, completely isolated workspace for your restaurant with its own menu, tables, signed QR codes, analytics, and separate role-based staff logins.
        </p>

        <div style="display:grid;gap:12px;">
          <div class="feature-check-row">
            <span class="step-ico">${icon('shield', 18)}</span>
            <div>
              <strong>Strict Tenant Isolation</strong>
              <p>Each table link is cryptographically signed strictly for your restaurant and table number.</p>
            </div>
          </div>
          <div class="feature-check-row">
            <span class="step-ico">${icon('lock', 18)}</span>
            <div>
              <strong>Separate Staff Logins</strong>
              <p>Assign distinct PINs for Owner, Counter, Kitchen, and Waiter desks. PINs are hashed with scrypt.</p>
            </div>
          </div>
          <div class="feature-check-row">
            <span class="step-ico">${icon('utensils', 18)}</span>
            <div>
              <strong>Zero Login for Guests</strong>
              <p>Diners open their table menu directly to browse dishes, order, call waiters, play games, and pay.</p>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2 style="margin:0 0 4px;font-size:1.25rem;">Business Profile &amp; Access Setup</h2>
        <p style="margin:0 0 16px;color:var(--text-muted);font-size:0.84rem;">All fields marked with * are required.</p>
        <form id="register-restaurant-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Restaurant Name *</label>
              <input name="name" class="form-control" minlength="2" maxlength="80" required />
            </div>
            <div class="form-group">
              <label class="form-label">URL Code (optional)</label>
              <input name="slug" class="form-control" maxlength="48" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Tagline</label>
            <input name="tagline" class="form-control" maxlength="120" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Cuisine Type *</label>
              <input name="cuisine" class="form-control" value="Bangladeshi & Grill" required />
            </div>
            <div class="form-group">
              <label class="form-label">Phone Number</label>
              <input name="phone" class="form-control" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Address / Branch</label>
            <input name="address" class="form-control" />
          </div>

          <div class="form-row-4">
            <div class="form-group">
              <label class="form-label">Tables</label>
              <input name="tableCount" type="number" min="1" max="100" class="form-control" value="6" required />
            </div>
            <div class="form-group">
              <label class="form-label">Currency</label>
              <input name="currency" class="form-control" value="৳" maxlength="5" />
            </div>
            <div class="form-group">
              <label class="form-label">VAT (%)</label>
              <input name="vatRate" type="number" step="0.5" min="0" max="30" class="form-control" value="5" />
            </div>
            <div class="form-group">
              <label class="form-label">Service (%)</label>
              <input name="serviceChargeRate" type="number" step="0.5" min="0" max="25" class="form-control" value="10" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Owner Full Name *</label>
              <input name="ownerName" class="form-control" required />
            </div>
            <div class="form-group">
              <label class="form-label">Brand Accent Color</label>
              <input name="accentColor" type="color" class="form-control" style="height:42px;padding:4px;" value="#E85D26" />
            </div>
          </div>

          <div style="border-top:1px solid var(--border);margin:14px 0 12px;padding-top:12px;">
            <strong style="font-size:0.9rem;">${icon('key', 15)} Staff Login Credentials (Username + PIN or Password)</strong>
            <p style="margin:2px 0 10px;color:var(--text-muted);font-size:0.8rem;">Each account uses a unique username and a 4-64 character PIN or password. Leave usernames as suggested or customize them.</p>
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Owner Username</label>
                <input name="ownerUsername" id="reg-owner-user" class="form-control" autocapitalize="none" />
              </div>
              <div class="form-group">
                <label class="form-label">Owner PIN / Password *</label>
                <input name="ownerPin" type="password" minlength="4" maxlength="64" class="form-control" required />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Counter Username</label>
                <input name="counterUsername" id="reg-counter-user" class="form-control" autocapitalize="none" />
              </div>
              <div class="form-group">
                <label class="form-label">Counter PIN / Password *</label>
                <input name="counterPin" type="password" minlength="4" maxlength="64" class="form-control" required />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Kitchen Username</label>
                <input name="kitchenUsername" id="reg-kitchen-user" class="form-control" autocapitalize="none" />
              </div>
              <div class="form-group">
                <label class="form-label">Kitchen PIN / Password *</label>
                <input name="kitchenPin" type="password" minlength="4" maxlength="64" class="form-control" required />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Waiter Username</label>
                <input name="waiterUsername" id="reg-waiter-user" class="form-control" autocapitalize="none" />
              </div>
              <div class="form-group">
                <label class="form-label">Waiter PIN / Password *</label>
                <input name="waiterPin" type="password" minlength="4" maxlength="64" class="form-control" required />
              </div>
            </div>
          </div>

          <div style="border-top:1px solid var(--border);margin:14px 0 12px;padding-top:12px;">
            <strong style="font-size:0.9rem;">${icon('card', 15)} Payment Bangla QR (for bKash, Nagad &amp; Card)</strong>
            <p style="margin:2px 0 10px;color:var(--text-muted);font-size:0.8rem;">Upload your restaurant's Bangla QR from your computer or phone. You can also update it later in Owner Settings.</p>
            <div class="photo-upload-box">
              <div class="photo-preview-frame" id="reg-bqr-preview" style="background:#fff;">
                <span class="photo-placeholder">${icon('card', 22)}<small>No Bangla QR</small></span>
              </div>
              <div class="photo-upload-controls">
                <label class="btn btn-secondary btn-sm photo-pick-btn" for="reg-bqr-file">
                  ${icon('download', 14)} Upload Bangla QR
                </label>
                <input id="reg-bqr-file" type="file" accept="image/*" class="hidden-file-input" />
                <button type="button" class="btn btn-danger btn-sm hidden" id="reg-bqr-clear">Remove</button>
                <small id="reg-bqr-status" style="color:var(--text-muted);font-size:0.78rem;">JPG, PNG, WebP, or GIF (max 5 MB).</small>
              </div>
            </div>
          </div>

          <button type="submit" id="reg-submit-btn" class="btn btn-primary btn-lg" style="width:100%;">
            ${icon('store', 18)} Create Restaurant Workspace
          </button>
        </form>
      </div>
    </section>
  `;
}

export function bindRegisterEvents(container, ctx) {
  const { apiPost, toast, setRegisteredResult, onRegisteredOwnerSession, rerender, navigateTo, loadRestaurants, selectStaffRestaurant } = ctx;

  const form = container.querySelector('#register-restaurant-form');
  let banglaQrDataUrl = '';
  const bqrFile = form?.querySelector('#reg-bqr-file');
  const bqrPreview = form?.querySelector('#reg-bqr-preview');
  const bqrClear = form?.querySelector('#reg-bqr-clear');
  const bqrStatus = form?.querySelector('#reg-bqr-status');

  bqrFile?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (bqrStatus) bqrStatus.textContent = 'Processing Bangla QR image...';
    try {
      banglaQrDataUrl = await fileToCompressedDataUrl(file, 1200, 0.92);
      if (bqrPreview) bqrPreview.innerHTML = `<img src="${esc(banglaQrDataUrl)}" alt="Bangla QR preview" style="object-fit:contain;background:#fff;" />`;
      bqrClear?.classList.remove('hidden');
      if (bqrStatus) bqrStatus.textContent = 'Bangla QR ready.';
    } catch (err) {
      banglaQrDataUrl = '';
      if (bqrStatus) bqrStatus.textContent = err.message;
      toast(err.message, 'error');
    } finally {
      bqrFile.value = '';
    }
  });

  bqrClear?.addEventListener('click', () => {
    banglaQrDataUrl = '';
    if (bqrPreview) bqrPreview.innerHTML = `<span class="photo-placeholder">${icon('card', 22)}<small>No Bangla QR</small></span>`;
    bqrClear?.classList.add('hidden');
    if (bqrStatus) bqrStatus.textContent = 'Bangla QR removed.';
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#reg-submit-btn');
    const fd = new FormData(e.target);
    const payload = {
      name: fd.get('name'),
      slug: fd.get('slug') || undefined,
      tagline: fd.get('tagline') || undefined,
      cuisine: fd.get('cuisine'),
      phone: fd.get('phone') || '',
      address: fd.get('address') || '',
      tableCount: Number(fd.get('tableCount') || 6),
      currency: fd.get('currency') || '৳',
      vatRate: Number(fd.get('vatRate') ?? 5),
      serviceChargeRate: Number(fd.get('serviceChargeRate') ?? 10),
      ownerName: fd.get('ownerName'),
      accentColor: fd.get('accentColor') || '#E85D26',
      ownerUsername: fd.get('ownerUsername') || undefined,
      counterUsername: fd.get('counterUsername') || undefined,
      kitchenUsername: fd.get('kitchenUsername') || undefined,
      waiterUsername: fd.get('waiterUsername') || undefined,
      ownerPin: fd.get('ownerPin'),
      counterPin: fd.get('counterPin'),
      kitchenPin: fd.get('kitchenPin'),
      waiterPin: fd.get('waiterPin'),
      banglaQrDataUrl: banglaQrDataUrl || undefined,
    };
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Creating restaurant workspace...';
    }
    try {
      const res = await apiPost('/api/restaurants', payload);
      await loadRestaurants().catch(() => {});
      if (onRegisteredOwnerSession && res.employee) {
        onRegisteredOwnerSession(res);
      }
      setRegisteredResult(res);
      toast(`${res.restaurant.name} registered successfully.`, 'success');
      rerender();
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `${icon('store', 18)} Create Restaurant Workspace`;
      }
      toast(err.message, 'error');
    }
  });

  container.querySelectorAll('[data-copy-text]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copyText);
        toast('Link copied to clipboard.', 'success');
      } catch {
        toast('Unable to copy automatically. Select the URL manually.', 'info');
      }
    });
  });

  container.querySelector('#reg-print-qr')?.addEventListener('click', () => window.print());

  container.querySelector('#reg-open-owner')?.addEventListener('click', async () => {
    const res = ctx.getRegisteredResult();
    if (!res) return;
    await selectStaffRestaurant(res.restaurant.slug, 'owner');
  });

  container.querySelector('#reg-register-another')?.addEventListener('click', () => {
    setRegisteredResult(null);
    rerender();
  });

  container.querySelector('#reg-back-home')?.addEventListener('click', () => {
    setRegisteredResult(null);
    navigateTo('/', 'hub');
  });
}
