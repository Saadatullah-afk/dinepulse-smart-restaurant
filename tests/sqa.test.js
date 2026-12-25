import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { generateQrMatrix, generateQrSvg } from '../src/qr.js';

async function startTestServer() {
  const app = createApp({ dbPath: ':memory:', seed: true });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { baseUrl, close: app.close };
}

async function req(baseUrl, path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: res.headers };
}

test('SQA 1: Pure-JS QR Generator produces valid matrix with 3 finder patterns and SVG', () => {
  const url = 'http://127.0.0.1:3000/?restaurant=dawat-e-bangla&table=3';
  const matrix = generateQrMatrix(url);
  const size = matrix.length;
  assert.ok(size >= 21 && (size - 17) % 4 === 0, `Unexpected QR size: ${size}`);

  // Check top-left, top-right, bottom-left 7x7 finder outer borders
  for (let i = 0; i < 7; i++) {
    assert.equal(matrix[0][i], 1);
    assert.equal(matrix[6][i], 1);
    assert.equal(matrix[0][size - 7 + i], 1);
    assert.equal(matrix[size - 7][i], 1);
  }
  // Dark module at (size - 8, 8)
  assert.equal(matrix[size - 8][8], 1);

  const svg = generateQrSvg(url);
  assert.ok(svg.startsWith('<svg ') && svg.includes('</svg>'));
});

test('SQA 2: Full E2E Dining Lifecycle (Order -> Counter -> Kitchen -> Waiter -> Bill -> Pay -> Receipt -> Feedback)', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Login Counter, Kitchen, Waiter, Owner for Dawat-e-Bangla (rest_dawat)
    const counterLogin = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'counter', pin: '2222' },
    });
    assert.equal(counterLogin.status, 200);
    const counterToken = counterLogin.json.token;

    const kitchenLogin = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'kitchen', pin: '3333' },
    });
    assert.equal(kitchenLogin.status, 200);
    const kitchenToken = kitchenLogin.json.token;

    const waiterLogin = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'waiter', pin: '4444' },
    });
    assert.equal(waiterLogin.status, 200);
    const waiterToken = waiterLogin.json.token;

    // Customer at Table 4 places order with size + addon customization
    // Old Dhaka Mutton Kacchi: base 520 + Royal Platter (+240) + Borhani Glass (+80) = 840 * 2 = 1680
    const orderRes = await req(baseUrl, '/api/restaurants/rest_dawat/tables/4/orders', {
      method: 'POST',
      body: {
        customerName: 'SQA Tester',
        notes: 'Extra hot please',
        items: [
          {
            menuItemId: 'menu_d_kacchi',
            quantity: 2,
            selectedSize: 'Royal Platter',
            selectedSpice: 'Naga Kick',
            addons: ['Borhani Glass'],
          },
        ],
      },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.json.order.status, 'pending_approval');
    assert.equal(orderRes.json.order.subtotal, 1680);
    const orderId = orderRes.json.order.id;

    // Kitchen CANNOT jump straight to preparing before Counter approves
    const invalidKds = await req(baseUrl, `/api/restaurants/rest_dawat/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'x-staff-token': kitchenToken },
      body: { status: 'preparing' },
    });
    assert.equal(invalidKds.status, 409);

    // Counter accepts order
    const acceptRes = await req(baseUrl, `/api/restaurants/rest_dawat/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'x-staff-token': counterToken },
      body: { status: 'accepted' },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.json.order.status, 'accepted');

    // Kitchen moves accepted -> preparing -> ready -> completed
    for (const st of ['preparing', 'ready', 'completed']) {
      const kRes = await req(baseUrl, `/api/restaurants/rest_dawat/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'x-staff-token': kitchenToken },
        body: { status: st },
      });
      assert.equal(kRes.status, 200);
      assert.equal(kRes.json.order.status, st);
    }

    // Customer requests waiter assistance -> waiter accepts -> resolves
    const wReq = await req(baseUrl, '/api/restaurants/rest_dawat/tables/4/waiter-requests', {
      method: 'POST',
      body: { requestType: 'water', message: 'Cold water please' },
    });
    assert.equal(wReq.status, 201);
    const wReqId = wReq.json.request.id;

    const wAcc = await req(baseUrl, `/api/restaurants/rest_dawat/waiter-requests/${wReqId}`, {
      method: 'PATCH',
      headers: { 'x-staff-token': waiterToken },
      body: { status: 'accepted' },
    });
    assert.equal(wAcc.status, 200);
    assert.equal(wAcc.json.request.status, 'accepted');
    assert.equal(wAcc.json.request.assignedEmployeeName, 'Rahim Mia');

    const wDone = await req(baseUrl, `/api/restaurants/rest_dawat/waiter-requests/${wReqId}`, {
      method: 'PATCH',
      headers: { 'x-staff-token': waiterToken },
      body: { status: 'resolved' },
    });
    assert.equal(wDone.status, 200);
    assert.equal(wDone.json.request.status, 'resolved');

    // Customer requests bill
    const billReq = await req(baseUrl, '/api/restaurants/rest_dawat/tables/4/bill-request', {
      method: 'POST',
      body: {},
    });
    assert.equal(billReq.status, 201);
    const billId = billReq.json.bill.id;
    assert.equal(billReq.json.bill.subtotal, 1680);

    // Customer CANNOT pay before Counter sends digital bill
    const earlyPay = await req(baseUrl, `/api/restaurants/rest_dawat/tables/4/bills/${billId}/pay`, {
      method: 'POST',
      body: { paymentMethod: 'bkash' },
    });
    assert.equal(earlyPay.status, 409);

    // Counter prepares & sends bill with 80 discount
    // 1680 + 5% VAT (84) + 10% Service (168) - 80 discount = 1852
    const sendBill = await req(baseUrl, `/api/restaurants/rest_dawat/bills/${billId}/send`, {
      method: 'POST',
      headers: { 'x-staff-token': counterToken },
      body: { discountAmount: 80, notes: 'Thank you for dining!' },
    });
    assert.equal(sendBill.status, 200);
    assert.equal(sendBill.json.bill.status, 'sent');
    assert.equal(sendBill.json.bill.totalAmount, 1852);

    // Customer pays via bKash
    const payRes = await req(baseUrl, `/api/restaurants/rest_dawat/tables/4/bills/${billId}/pay`, {
      method: 'POST',
      body: { paymentMethod: 'bkash' },
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.json.receipt.status, 'paid');
    assert.ok(payRes.json.receipt.receiptNumber.startsWith('RCP-4-'));

    // Double payment MUST be blocked
    const dupPay = await req(baseUrl, `/api/restaurants/rest_dawat/tables/4/bills/${billId}/pay`, {
      method: 'POST',
      body: { paymentMethod: 'bkash' },
    });
    assert.equal(dupPay.status, 409);

    // Table 4 state after payment has clean running tab (0) and table status available
    const t4State = await req(baseUrl, '/api/restaurants/rest_dawat/tables/4/state');
    assert.equal(t4State.status, 200);
    assert.equal(t4State.json.table.status, 'available');
    assert.equal(t4State.json.runningTab.orderCount, 0);

    // Customer submits 5-star feedback
    const fbRes = await req(baseUrl, '/api/restaurants/rest_dawat/tables/4/feedback', {
      method: 'POST',
      body: { rating: 5, comment: 'Fast KDS and awesome Kacchi!', billId },
    });
    assert.equal(fbRes.status, 201);
  } finally {
    await close();
  }
});

test('SQA 3: Multi-Tenant Isolation, Security & Edge Case Guards', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Login as Owner of Restaurant 1 (rest_dawat)
    const owner1 = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'owner', pin: '1111' },
    });
    assert.equal(owner1.status, 200);
    const token1 = owner1.json.token;

    // Attempt to use Restaurant 1 owner token on Restaurant 2 (rest_ember) -> 403 Forbidden
    const crossTenant = await req(baseUrl, '/api/restaurants/rest_ember/owner/overview', {
      headers: { 'x-staff-token': token1 },
    });
    assert.equal(crossTenant.status, 403);

    // Attempt to order Restaurant 2 menu item from Restaurant 1 Table 2 -> 404 Not Found
    const crossMenuOrder = await req(baseUrl, '/api/restaurants/rest_dawat/tables/2/orders', {
      method: 'POST',
      body: {
        items: [{ menuItemId: 'menu_e_ramen', quantity: 1 }],
      },
    });
    assert.equal(crossMenuOrder.status, 404);

    // Owner marks dish out-of-stock -> Customer cannot order it (409)
    const markOut = await req(baseUrl, '/api/restaurants/rest_dawat/menu/menu_d_borhani', {
      method: 'PATCH',
      headers: { 'x-staff-token': token1 },
      body: { available: false },
    });
    assert.equal(markOut.status, 200);

    const outOrder = await req(baseUrl, '/api/restaurants/rest_dawat/tables/2/orders', {
      method: 'POST',
      body: { items: [{ menuItemId: 'menu_d_borhani', quantity: 1 }] },
    });
    assert.equal(outOrder.status, 409);

    // Cannot request bill with 0 active orders on Table 2
    const emptyBill = await req(baseUrl, '/api/restaurants/rest_dawat/tables/2/bill-request', {
      method: 'POST',
      body: {},
    });
    assert.equal(emptyBill.status, 400);

    // Cannot delete the last owner of a restaurant
    const delOwner = await req(baseUrl, '/api/restaurants/rest_dawat/employees/emp_d_owner', {
      method: 'DELETE',
      headers: { 'x-staff-token': token1 },
    });
    assert.equal(delOwner.status, 409);

    // Static path traversal protection
    const traversal = await req(baseUrl, '/../package.json');
    assert.ok(!traversal.text.includes('"dinepulse-smart-restaurant"'), 'Path traversal leaked package.json');

    // Onboard a brand-new restaurant tenant
    const newRest = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: {
        name: 'Sylhet Tea Lounge',
        cuisine: 'Cafe & Snacks',
        tableCount: 3,
        vatRate: 5,
        serviceChargeRate: 0,
        ownerName: 'Zayed',
        ownerPin: '9999',
      },
    });
    assert.equal(newRest.status, 201);
    const bootNew = await req(baseUrl, `/api/restaurants/${newRest.json.restaurant.slug}/bootstrap?table=1`);
    assert.equal(bootNew.status, 200);
    assert.equal(bootNew.json.tables.length, 3);
  } finally {
    await close();
  }
});

test('SQA 4: Real-Time SSE Broadcasts order:created to Connected Listeners', async () => {
  const { baseUrl, close } = await startTestServer();
  const abort = new AbortController();
  try {
    const sseRes = await fetch(`${baseUrl}/api/events?restaurantId=rest_dawat`, {
      signal: abort.signal,
    });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();

    // Read initial connected event
    let chunk = await reader.read();
    const firstText = decoder.decode(chunk.value);
    assert.ok(firstText.includes('event: connected'));

    // Trigger an order creation
    const orderRes = await req(baseUrl, '/api/restaurants/rest_dawat/tables/5/orders', {
      method: 'POST',
      body: { items: [{ menuItemId: 'menu_d_fuchka', quantity: 1 }] },
    });
    assert.equal(orderRes.status, 201);

    // Expect SSE order:created
    let received = '';
    while (!received.includes('event: order:created')) {
      const next = await reader.read();
      if (next.done) break;
      received += decoder.decode(next.value);
    }
    assert.ok(received.includes('event: order:created'));
    assert.ok(received.includes(orderRes.json.order.id));
  } finally {
    abort.abort();
    await close();
  }
});

test('SQA 5: QR Version >= 7 Long URLs, Order Rejection, Games Leaderboard & Off-Duty Staff Lock', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Version >= 7 QR payload (> 124 bytes)
    const longUrl = 'https://dinepulse.example.com/restaurants/very-long-restaurant-slug-bangladesh-dhaka/tables/12?ref=qr_table_stand_2026_edition_premium';
    const longMat = generateQrMatrix(longUrl);
    assert.ok(longMat.length >= 45, `Expected version 7+ matrix (>=45), got ${longMat.length}`);

    // Login owner & counter
    const owner = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'owner', pin: '1111' },
    });
    const counter = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'counter', pin: '2222' },
    });

    // Reject an order & verify it is excluded from billing
    const ord = await req(baseUrl, '/api/restaurants/rest_dawat/tables/6/orders', {
      method: 'POST',
      body: { items: [{ menuItemId: 'menu_d_fuchka', quantity: 1 }] },
    });
    assert.equal(ord.status, 201);

    const rej = await req(baseUrl, `/api/restaurants/rest_dawat/orders/${ord.json.order.id}/status`, {
      method: 'PATCH',
      headers: { 'x-staff-token': counter.json.token },
      body: { status: 'rejected', reason: 'Kitchen closed fuchka station' },
    });
    assert.equal(rej.status, 200);
    assert.equal(rej.json.order.status, 'rejected');

    const billAfterReject = await req(baseUrl, '/api/restaurants/rest_dawat/tables/6/bill-request', {
      method: 'POST',
      body: {},
    });
    assert.equal(billAfterReject.status, 400);

    // Games score submission & leaderboard aggregation
    const gRes = await req(baseUrl, '/api/restaurants/rest_dawat/tables/6/games/score', {
      method: 'POST',
      body: { gameType: 'trivia', score: 920, playerName: 'VIP Table 6', details: '5/5' },
    });
    assert.equal(gRes.status, 201);
    assert.ok(gRes.json.leaderboard.topScores.some((s) => s.playerName === 'VIP Table 6' && s.score === 920));

    // Set counter off-duty -> existing counter session must immediately be blocked (403)
    const offDuty = await req(baseUrl, '/api/restaurants/rest_dawat/employees/emp_d_counter', {
      method: 'PATCH',
      headers: { 'x-staff-token': owner.json.token },
      body: { onDuty: false },
    });
    assert.equal(offDuty.status, 200);

    const blockedDash = await req(baseUrl, '/api/restaurants/rest_dawat/staff/dashboard', {
      headers: { 'x-staff-token': counter.json.token },
    });
    assert.equal(blockedDash.status, 403);
  } finally {
    await close();
  }
});

test('SQA 6: Every Seeded Menu Item Has a Valid Served Food Photo (image/jpeg) & Custom URL Support', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    for (const slug of ['dawat-e-bangla', 'spice-and-ember']) {
      const boot = await req(baseUrl, `/api/restaurants/${slug}/bootstrap?table=1`);
      assert.equal(boot.status, 200);
      assert.ok(boot.json.menu.length > 0);
      if (slug === 'dawat-e-bangla') {
        assert.ok(boot.json.menu.some((m) => m.id === 'menu_sb_beef_khichuri'), 'Missing Shahi Bangla Beef Khichuri');
        assert.ok(boot.json.menu.some((m) => m.id === 'menu_sb_kala_bhuna'), 'Missing Shahi Bangla Kala Bhuna');
        assert.ok(boot.json.menu.some((m) => m.id === 'menu_sb_bhorta_platter'), 'Missing Shahi Bangla Bhorta Platter');
      }
      for (const item of boot.json.menu) {
        assert.ok(item.imageUrl.startsWith('/images/food/'), `Missing imageUrl for ${item.name}`);
        const imgRes = await fetch(`${baseUrl}${item.imageUrl}`);
        assert.equal(imgRes.status, 200, `Photo failed for ${item.imageUrl}`);
        assert.equal(imgRes.headers.get('content-type'), 'image/jpeg');
        const buf = await imgRes.arrayBuffer();
        assert.ok(buf.byteLength > 10000, `Photo too small for ${item.imageUrl}`);
      }
    }

    // Also verify Owner can create a dish with a custom imageUrl
    const owner = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'owner', pin: '1111' },
    });
    const created = await req(baseUrl, '/api/restaurants/rest_dawat/menu', {
      method: 'POST',
      headers: { 'x-staff-token': owner.json.token },
      body: {
        name: 'Shorshe Ilish',
        category: 'Mains',
        price: 650,
        artKey: 'plate',
        imageUrl: 'https://example.com/ilish.jpg',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.item.imageUrl, 'https://example.com/ilish.jpg');
  } finally {
    await close();
  }
});

test('SQA 7: Vercel Serverless Handler (/api/index.js) Works with VERCEL=1 & /tmp SQLite', async () => {
  const http = await import('node:http');
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  const { default: vercelHandler } = await import('../api/index.js');
  const srv = http.createServer(vercelHandler);
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;
  try {
    const h = await req(baseUrl, '/api/health');
    assert.equal(h.status, 200);
    assert.equal(h.json.ok, true);

    const boot = await req(baseUrl, '/api/restaurants/dawat-e-bangla/bootstrap?table=1');
    assert.equal(boot.status, 200);
    assert.ok(boot.json.menu.some((m) => m.id === 'menu_sb_beef_khichuri'));

    const sse = await req(baseUrl, '/api/events?restaurantId=rest_dawat');
    assert.equal(sse.status, 200);
    assert.ok(sse.text.includes('"serverless":true'));
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('SQA 8: Security Hardening (Scrypt PIN Hashing, Rate Limit Lockout, HttpOnly Cookie & Signed Table QR)', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // 1. Owner login sets HttpOnly cookie & never exposes plain PINs in owner overview
    const loginRes = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'owner', pin: '1111' },
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('dp_staff_token='), 'Expected HttpOnly session cookie');
    assert.ok(setCookie.includes('HttpOnly'), 'Expected HttpOnly flag');

    const cookieVal = setCookie.split(';')[0];
    const meRes = await req(baseUrl, '/api/staff/me', { headers: { cookie: cookieVal } });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.employee.role, 'owner');

    const ownerOverview = await req(baseUrl, '/api/restaurants/rest_dawat/owner/overview', {
      headers: { cookie: cookieVal },
    });
    assert.equal(ownerOverview.status, 200);
    assert.ok(ownerOverview.json.employees.length >= 4);
    for (const emp of ownerOverview.json.employees) {
      assert.equal(emp.pin, undefined, 'Owner overview must never return plain PINs');
    }

    // 2. Signed QR token validation: valid token works, tampered token gets 403
    const boot = await req(baseUrl, '/api/restaurants/rest_dawat/bootstrap?table=1');
    assert.equal(boot.status, 200);
    assert.ok(boot.json.tableToken, 'Bootstrap should issue signed tableToken');

    const okState = await req(baseUrl, `/api/restaurants/rest_dawat/tables/1/state?t=${encodeURIComponent(boot.json.tableToken)}`);
    assert.equal(okState.status, 200);

    const badState = await req(baseUrl, '/api/restaurants/rest_dawat/tables/1/state?t=tampered_token');
    assert.equal(badState.status, 403);

    // 3. Login rate limiting locks out after 5 failed attempts
    for (let i = 0; i < 4; i++) {
      const fail = await req(baseUrl, '/api/staff/login', {
        method: 'POST',
        body: { restaurantId: 'rest_dawat', role: 'waiter', pin: '0000' },
      });
      assert.equal(fail.status, 401);
    }
    const locked = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'waiter', pin: '0000' },
    });
    assert.equal(locked.status, 429);
  } finally {
    await close();
  }
});

test('SQA 9: Multi-Tenant Registration, Strict QR Isolation, Cookie Logout & All Customer Token Guards', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // 1. Register a brand-new restaurant with custom slug, address, phone, custom PINs, and invalid NaN rates
    const reg = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: {
        name: 'Padma Spice House',
        slug: 'padma-spice',
        tagline: 'Fresh River Fish & Curry',
        cuisine: 'Bengali Seafood',
        address: 'House 8, Road 4, Dhanmondi, Dhaka',
        phone: '+880 1711-000111',
        tableCount: 3,
        vatRate: 'invalid_nan',
        serviceChargeRate: 'also_nan',
        ownerName: 'Farzana Haque',
        ownerPin: '7171',
        counterPin: '7272',
        kitchenPin: '7373',
        waiterPin: '7474',
      },
    });
    assert.equal(reg.status, 201);
    const rest = reg.json.restaurant;
    assert.equal(rest.slug, 'padma-spice');
    assert.equal(rest.address, 'House 8, Road 4, Dhanmondi, Dhaka');
    assert.equal(rest.phone, '+880 1711-000111');
    assert.equal(rest.vatRate, 5, 'Invalid VAT should safely fall back to 5');
    assert.equal(rest.serviceChargeRate, 10, 'Invalid service charge should safely fall back to 10');
    assert.equal(reg.json.tables.length, 3);
    assert.ok(reg.json.tables[0].signedUrl.includes('/r/padma-spice?table=1&t='));
    assert.ok(reg.json.accessLinks.ownerLoginUrl.endsWith('/r/padma-spice/owner'));

    // Duplicate explicit slug must return 409
    const dupSlug = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: { name: 'Another Place', slug: 'padma-spice', ownerPin: '8888' },
    });
    assert.equal(dupSlug.status, 409);

    // 2. Strict QR enforcement on bootstrap
    const missingTok = await req(baseUrl, '/api/restaurants/padma-spice/bootstrap?table=1&strictQr=1');
    assert.equal(missingTok.status, 403);

    const badTok = await req(baseUrl, '/api/restaurants/padma-spice/bootstrap?table=1&strictQr=1&t=wrongtoken');
    assert.equal(badTok.status, 403);

    const validTok = new URL(reg.json.tables[0].signedUrl).searchParams.get('t');
    const okStrict = await req(baseUrl, `/api/restaurants/padma-spice/bootstrap?table=1&strictQr=1&t=${encodeURIComponent(validTok)}`);
    assert.equal(okStrict.status, 200);
    assert.equal(okStrict.json.restaurant.slug, 'padma-spice');
    assert.equal(okStrict.json.tables.length, 0, 'Strict QR mode must not expose other tables');
    assert.ok(okStrict.json.menu.length > 0);

    // Token for Restaurant A (dawat-e-bangla) must NOT unlock Restaurant B (padma-spice)
    const dawatBoot = await req(baseUrl, '/api/restaurants/dawat-e-bangla/bootstrap?table=1');
    const crossTok = await req(baseUrl, `/api/restaurants/padma-spice/bootstrap?table=1&strictQr=1&t=${encodeURIComponent(dawatBoot.json.tableToken)}`);
    assert.equal(crossTok.status, 403);

    // 3. All customer table mutation endpoints must reject tampered QR tokens with 403
    for (const [path, body] of [
      ['/api/restaurants/padma-spice/tables/1/waiter-requests', { requestType: 'water' }],
      ['/api/restaurants/padma-spice/tables/1/bill-request', {}],
      ['/api/restaurants/padma-spice/tables/1/bills/fake/pay', { paymentMethod: 'cash' }],
      ['/api/restaurants/padma-spice/tables/1/games/score', { gameType: 'trivia', score: 100 }],
      ['/api/restaurants/padma-spice/tables/1/feedback', { rating: 5 }],
    ]) {
      const resBad = await req(baseUrl, path, {
        method: 'POST',
        headers: { 'x-table-token': 'tampered_qr_tok' },
        body,
      });
      assert.equal(resBad.status, 403, `Expected 403 for tampered token on ${path}`);
    }

    // 4. New waiter request types ('condiments', 'high_chair') succeed with valid token
    for (const rType of ['condiments', 'high_chair']) {
      const wr = await req(baseUrl, '/api/restaurants/padma-spice/tables/1/waiter-requests', {
        method: 'POST',
        headers: { 'x-table-token': validTok },
        body: { requestType: rType, message: `Need ${rType}` },
      });
      assert.equal(wr.status, 201);
      assert.equal(wr.json.request.requestType, rType);
    }

    // 5. Custom role PINs work, registration auto-logs in owner, and cookie-only logout revokes server session
    const regCookieVal = (reg.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(regCookieVal.includes('dp_staff_token='), 'Registration must auto-set owner HttpOnly cookie');

    // Newly registered restaurant MUST appear in GET /api/restaurants
    const listRes = await req(baseUrl, '/api/restaurants');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.json.restaurants.some((r) => r.slug === 'padma-spice'), 'Registered restaurant missing from list');

    // QR SVG endpoint must be locked to authenticated restaurant Owner only
    const qrAnon = await req(baseUrl, `/api/restaurants/${rest.id}/qr/1.svg`);
    assert.equal(qrAnon.status, 401, 'QR endpoint must reject unauthenticated requests');
    const qrOwner = await req(baseUrl, `/api/restaurants/${rest.id}/qr/1.svg`, { headers: { cookie: regCookieVal } });
    assert.equal(qrOwner.status, 200);
    assert.ok(qrOwner.headers.get('content-type').includes('image/svg+xml'));

    const ownerLogin = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: rest.id, role: 'owner', pin: '7171' },
    });
    assert.equal(ownerLogin.status, 200);
    const cookieVal = (ownerLogin.headers.get('set-cookie') || '').split(';')[0];

    const meBefore = await req(baseUrl, '/api/staff/me', { headers: { cookie: cookieVal } });
    assert.equal(meBefore.status, 200);
    assert.equal(meBefore.json.restaurant.slug, 'padma-spice');

    const logoutRes = await req(baseUrl, '/api/staff/logout', {
      method: 'POST',
      headers: { cookie: cookieVal },
    });
    assert.equal(logoutRes.status, 200);

    const meAfter = await req(baseUrl, '/api/staff/me', { headers: { cookie: cookieVal } });
    assert.equal(meAfter.status, 401, 'Cookie-only logout must revoke server-side session');

    // Old demo PIN 1111 must NOT work for the newly registered restaurant
    const wrongPin = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: rest.id, role: 'owner', pin: '1111' },
    });
    assert.equal(wrongPin.status, 401);

    // Custom counter/kitchen/waiter PINs work
    for (const [role, pin] of [['counter', '7272'], ['kitchen', '7373'], ['waiter', '7474']]) {
      const rl = await req(baseUrl, '/api/staff/login', {
        method: 'POST',
        body: { restaurantId: rest.id, role, pin },
      });
      assert.equal(rl.status, 200, `Expected ${role} custom PIN login to succeed`);
    }
  } finally {
    await close();
  }
});

test('SQA 10: Codebase Has Zero Emojis/Pictographs and Customer View Has No QR UI', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join, extname } = await import('node:path');
  const emojiRe = /[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu;
  const exts = new Set(['.js', '.html', '.css', '.json', '.svg']);
  const offenders = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== 'data') walk(p);
      else if (exts.has(extname(entry.name))) {
        const txt = readFileSync(p, 'utf8');
        const matches = txt.match(emojiRe);
        if (matches) offenders.push(`${p}: ${[...new Set(matches)].join(' ')}`);
      }
    }
  }
  walk(process.cwd());
  assert.deepEqual(offenders, [], `Found unexpected emojis:\n${offenders.join('\n')}`);

  for (const fname of ['customer.js', 'customer-tabs.js', 'customer-modals.js', 'games.js', 'hub.js']) {
    const content = readFileSync(join(process.cwd(), 'public', 'js', fname), 'utf8');
    assert.ok(!/\bqr\b/i.test(content), `File ${fname} must not contain QR UI references`);
  }
  const billingContent = readFileSync(join(process.cwd(), 'public', 'js', 'customer-billing.js'), 'utf8');
  assert.ok(billingContent.includes('Bangla QR'), 'customer-billing.js should display Bangla QR for digital payment methods');
  assert.ok(billingContent.includes("cs.selectedPayMethod !== 'cash'"), 'Bangla QR must only show for bKash, Nagad, or Card');
  const hubContent = readFileSync(join(process.cwd(), 'public', 'js', 'hub.js'), 'utf8');
  assert.ok(!/\bdemo\b/i.test(hubContent), 'Landing page hub.js must not contain demo content');
});

test('SQA 11: Owner Device Photo Upload (PNG Validation, Reject SVG/Fake, Serve & Attach to Menu)', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const owner = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'owner', pin: '1111' },
    });
    assert.equal(owner.status, 200);
    const token = owner.json.token;

    // Minimal valid 1x1 PNG
    const validPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const dataUrl = `data:image/png;base64,${validPngBase64}`;

    // Anonymous upload must fail (401)
    const anonUpload = await req(baseUrl, '/api/restaurants/rest_dawat/menu/upload-image', {
      method: 'POST',
      body: { dataUrl },
    });
    assert.equal(anonUpload.status, 401);

    // SVG upload must be rejected (400) to prevent XSS
    const svgUpload = await req(baseUrl, '/api/restaurants/rest_dawat/menu/upload-image', {
      method: 'POST',
      headers: { 'x-staff-token': token },
      body: { dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
    });
    assert.equal(svgUpload.status, 400);

    // Spoofed PNG (invalid magic bytes) must be rejected (400)
    const fakeUpload = await req(baseUrl, '/api/restaurants/rest_dawat/menu/upload-image', {
      method: 'POST',
      headers: { 'x-staff-token': token },
      body: { dataUrl: `data:image/png;base64,${Buffer.from('not-a-real-image-file-12345').toString('base64')}` },
    });
    assert.equal(fakeUpload.status, 400);

    // Valid PNG upload succeeds and is served cleanly with image/png
    const okUpload = await req(baseUrl, '/api/restaurants/rest_dawat/menu/upload-image', {
      method: 'POST',
      headers: { 'x-staff-token': token },
      body: { dataUrl },
    });
    assert.equal(okUpload.status, 201);
    assert.ok(okUpload.json.imageUrl.startsWith('/api/images/img_'));

    const fetched = await fetch(`${baseUrl}${okUpload.json.imageUrl}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.headers.get('content-type'), 'image/png');
    assert.equal(fetched.headers.get('x-content-type-options'), 'nosniff');

    // Attach uploaded photo to a newly created menu item
    const dish = await req(baseUrl, '/api/restaurants/rest_dawat/menu', {
      method: 'POST',
      headers: { 'x-staff-token': token },
      body: {
        name: 'Custom Uploaded Dish',
        category: 'Mains',
        price: 390,
        imageUrl: okUpload.json.imageUrl,
      },
    });
    assert.equal(dish.status, 201);
    assert.equal(dish.json.item.imageUrl, okUpload.json.imageUrl);
  } finally {
    await close();
  }
});

test('SQA 12: Shared Live Table Cart (Multi-Device Group Ordering, Table Isolation, SSE & Unified Submit)', async () => {
  const { baseUrl, close } = await startTestServer();
  const abort = new AbortController();
  try {
    const boot1 = await req(baseUrl, '/api/restaurants/dawat-e-bangla/bootstrap?table=1');
    const tok1 = boot1.json.tableToken;

    // Tampered token rejected on cart endpoints
    const badCart = await req(baseUrl, '/api/restaurants/dawat-e-bangla/tables/1/cart', {
      headers: { 'x-table-token': 'bad_token' },
    });
    assert.equal(badCart.status, 403);

    // Connect SSE listener for real-time cart:updated
    const sseRes = await fetch(`${baseUrl}/api/events?restaurantId=rest_dawat`, { signal: abort.signal });
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    await reader.read(); // connected

    // Device A (Ayesha) adds Mutton Kacchi to Table 1 shared cart
    const addA = await req(baseUrl, '/api/restaurants/dawat-e-bangla/tables/1/cart/items', {
      method: 'POST',
      headers: { 'x-table-token': tok1 },
      body: { menuItemId: 'menu_d_kacchi', quantity: 1, selectedSize: 'Regular', selectedSpice: 'Classic', addedBy: 'Ayesha' },
    });
    assert.equal(addA.status, 201);
    assert.equal(addA.json.cart.itemCount, 1);

    // Expect SSE cart:updated
    let sseBuf = '';
    while (!sseBuf.includes('event: cart:updated')) {
      const next = await reader.read();
      if (next.done) break;
      sseBuf += decoder.decode(next.value);
    }
    assert.ok(sseBuf.includes('event: cart:updated'));
    assert.ok(sseBuf.includes('Ayesha'));

    // Device B (Rafi) adds Fuchka to the SAME Table 1 shared cart
    const addB = await req(baseUrl, '/api/restaurants/dawat-e-bangla/tables/1/cart/items', {
      method: 'POST',
      headers: { 'x-table-token': tok1 },
      body: { menuItemId: 'menu_d_fuchka', quantity: 2, addedBy: 'Rafi' },
    });
    assert.equal(addB.status, 201);
    assert.equal(addB.json.cart.itemCount, 3);
    assert.equal(addB.json.cart.items.length, 2);
    assert.equal(addB.json.cart.subtotal, 520 + 160 * 2);

    // Device C at Table 2 must NOT see Table 1's cart
    const table2Cart = await req(baseUrl, '/api/restaurants/dawat-e-bangla/tables/2/cart');
    assert.equal(table2Cart.status, 200);
    assert.equal(table2Cart.json.cart.itemCount, 0);

    // Update Rafi's quantity from 2 to 1
    const rafiItem = addB.json.cart.items.find((i) => i.addedBy === 'Rafi');
    const patchRes = await req(baseUrl, `/api/restaurants/dawat-e-bangla/tables/1/cart/items/${rafiItem.id}`, {
      method: 'PATCH',
      headers: { 'x-table-token': tok1 },
      body: { quantity: 1 },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.cart.itemCount, 2);

    // Submit unified group order from shared cart
    const submitRes = await req(baseUrl, '/api/restaurants/dawat-e-bangla/tables/1/orders', {
      method: 'POST',
      headers: { 'x-table-token': tok1 },
      body: { fromSharedCart: true, customerName: 'Table 1 Friends', notes: 'Serve together' },
    });
    assert.equal(submitRes.status, 201);
    assert.equal(submitRes.json.order.items.length, 2);
    assert.equal(submitRes.json.order.subtotal, 520 + 160);
    assert.ok(submitRes.json.order.items.some((i) => i.notes.includes('Ayesha')));
    assert.ok(submitRes.json.order.items.some((i) => i.notes.includes('Rafi')));

    // Shared cart must now be empty
    const afterCart = await req(baseUrl, '/api/restaurants/dawat-e-bangla/tables/1/cart', {
      headers: { 'x-table-token': tok1 },
    });
    assert.equal(afterCart.json.cart.itemCount, 0);
  } finally {
    abort.abort();
    await close();
  }
});

test('SQA 13: Username + PIN/Password Login Across Multiple Restaurants (No Restaurant Dropdown)', async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { baseUrl, close } = await startTestServer();
  try {
    // 1. Verify login UI has NO restaurant selector dropdown and has username + password inputs
    const staffCounterJs = readFileSync(join(process.cwd(), 'public', 'js', 'staff-counter.js'), 'utf8');
    assert.ok(!staffCounterJs.includes('staff-rest-select'), 'Login page must not have Select Restaurant dropdown');
    assert.ok(staffCounterJs.includes('staff-username-input'), 'Login page must have username input');

    // 2. Register Restaurant A with custom usernames & alphanumeric password
    const regA = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: {
        name: 'Bistro Alpha',
        slug: 'bistro-alpha',
        ownerName: 'Alice',
        ownerUsername: 'alice.owner',
        ownerPassword: 'Alpha@Password1',
        counterUsername: 'alpha.desk',
        counterPin: '4321',
        kitchenUsername: 'alpha.chef',
        kitchenPin: '5432',
        waiterUsername: 'alpha.floor',
        waiterPin: '6543',
      },
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.json.usernames.owner, 'alice.owner');

    // 3. Duplicate username across a DIFFERENT restaurant must be rejected (409)
    const regDup = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: {
        name: 'Bistro Beta',
        slug: 'bistro-beta',
        ownerUsername: 'ALICE.OWNER', // case-insensitive collision
        ownerPin: '9999',
      },
    });
    assert.equal(regDup.status, 409);

    // 4. Login WITHOUT restaurantId or role — resolved solely by unique username
    const loginOwner = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { username: 'Alice.Owner', password: 'Alpha@Password1' },
    });
    assert.equal(loginOwner.status, 200);
    assert.equal(loginOwner.json.restaurant.slug, 'bistro-alpha');
    assert.equal(loginOwner.json.employee.role, 'owner');
    assert.equal(loginOwner.json.employee.username, 'alice.owner');

    // 5. Counter, kitchen, waiter login solely by username + PIN
    for (const [uname, secret, expectedRole] of [
      ['alpha.desk', '4321', 'counter'],
      ['alpha.chef', '5432', 'kitchen'],
      ['alpha.floor', '6543', 'waiter'],
    ]) {
      const r = await req(baseUrl, '/api/staff/login', {
        method: 'POST',
        body: { username: uname, password: secret },
      });
      assert.equal(r.status, 200, `Login failed for ${uname}`);
      assert.equal(r.json.employee.role, expectedRole);
      assert.equal(r.json.restaurant.slug, 'bistro-alpha');
    }

    // 6. Owner adds new waiter with username + password, then edits password
    const addedEmp = await req(baseUrl, `/api/restaurants/${regA.json.restaurant.id}/employees`, {
      method: 'POST',
      headers: { 'x-staff-token': loginOwner.json.token },
      body: { name: 'Rina', username: 'rina.alpha', role: 'waiter', pin: 'RinaPass!2' },
    });
    assert.equal(addedEmp.status, 201);
    assert.equal(addedEmp.json.employee.username, 'rina.alpha');

    const rinaLogin = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { username: 'rina.alpha', password: 'RinaPass!2' },
    });
    assert.equal(rinaLogin.status, 200);

    // 7. Rate limit lockout per username after 5 wrong attempts
    for (let i = 0; i < 4; i++) {
      const f = await req(baseUrl, '/api/staff/login', {
        method: 'POST',
        body: { username: 'alpha.desk', password: 'wrong' },
      });
      assert.equal(f.status, 401);
    }
    const locked = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { username: 'alpha.desk', password: 'wrong' },
    });
    assert.equal(locked.status, 429);
  } finally {
    await close();
  }
});

test('SQA 14: Bangla QR Upload During Registration, Owner Update/Removal & Tenant Isolation', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const png1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const png2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // 1. Register restaurant WITH Bangla QR image
    const reg = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: {
        name: 'QR Cafe Dhaka',
        slug: 'qr-cafe',
        ownerName: 'Nadia',
        ownerUsername: 'nadia.qrcafe',
        ownerPassword: 'SafePassword1',
        banglaQrDataUrl: png1,
      },
    });
    assert.equal(reg.status, 201);
    const qrUrl1 = reg.json.restaurant.banglaQrImage;
    assert.ok(qrUrl1.startsWith('/api/images/img_'), 'Expected saved Bangla QR URL');

    // Customer bootstrap for qr-cafe receives its Bangla QR
    const boot1 = await req(baseUrl, '/api/restaurants/qr-cafe/bootstrap?table=1');
    assert.equal(boot1.json.restaurant.banglaQrImage, qrUrl1);

    // Served cleanly with image/png
    const imgRes = await fetch(`${baseUrl}${qrUrl1}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');

    // Another restaurant MUST NOT receive qr-cafe's Bangla QR
    const dawatBoot = await req(baseUrl, '/api/restaurants/dawat-e-bangla/bootstrap?table=1');
    assert.equal(dawatBoot.json.restaurant.banglaQrImage, '');

    // 2. Owner uploads a NEW Bangla QR & updates settings
    const ownerToken = reg.json.token;
    const up2 = await req(baseUrl, `/api/restaurants/${reg.json.restaurant.id}/menu/upload-image`, {
      method: 'POST',
      headers: { 'x-staff-token': ownerToken },
      body: { dataUrl: png2 },
    });
    assert.equal(up2.status, 201);

    const upd = await req(baseUrl, `/api/restaurants/${reg.json.restaurant.id}/settings`, {
      method: 'PATCH',
      headers: { 'x-staff-token': ownerToken },
      body: { banglaQrImage: up2.json.imageUrl },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.restaurant.banglaQrImage, up2.json.imageUrl);

    // 3. Owner can remove Bangla QR cleanly
    const clr = await req(baseUrl, `/api/restaurants/${reg.json.restaurant.id}/settings`, {
      method: 'PATCH',
      headers: { 'x-staff-token': ownerToken },
      body: { banglaQrImage: '' },
    });
    assert.equal(clr.status, 200);
    assert.equal(clr.json.restaurant.banglaQrImage, '');
  } finally {
    await close();
  }
});

test('SQA 15: Menu Segments (All Grouped), Owner Cannot Switch Profiles & Full Owner Live Tracking API', async () => {
  const { MENU_SEGMENTS } = await import('../public/js/art.js');
  for (const seg of ['Appetizers', 'Main Courses', 'Chicken Items', 'Beef Items', 'Quick Bites', 'Drinks', 'Mocktails']) {
    assert.ok(MENU_SEGMENTS.includes(seg), `Missing menu segment: ${seg}`);
  }

  const { createStaffView } = await import('../public/js/staff.js');
  const ownerOnlyView = createStaffView({
    getState: () => ({
      restaurant: { id: 'rest_1', name: 'Test', currency: '৳' },
      staffSessions: { rest_1: { id: 'emp_1', role: 'owner', name: 'Owner', token: 'tok' } },
      ownerData: null,
    }),
    apiFetch: async () => {}, toast: () => {}, openModal: () => {}, closeModal: () => {},
    refreshStaffData: async () => {}, refreshBootstrap: async () => {},
  });
  // Owner must NOT render Counter operational view directly — stays locked to login/own portal
  assert.ok(ownerOnlyView.render('counter').includes('staff-login-form'), 'Owner must not switch into Counter profile view');

  const { baseUrl, close } = await startTestServer();
  try {
    const owner = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'owner', pin: '1111' },
    });
    assert.equal(owner.status, 200);

    const ov = await req(baseUrl, '/api/restaurants/rest_dawat/owner/overview', {
      headers: { 'x-staff-token': owner.json.token },
    });
    assert.equal(ov.status, 200);
    assert.ok(Array.isArray(ov.json.recentOrders) && ov.json.recentOrders.length >= 2);
    assert.ok(Array.isArray(ov.json.waiterRequests) && ov.json.waiterRequests.length >= 1);
    assert.ok(Array.isArray(ov.json.recentBills));
    assert.ok(ov.json.paymentBreakdown && 'bkash' in ov.json.paymentBreakdown && 'nagad' in ov.json.paymentBreakdown);
    assert.ok(typeof ov.json.metrics.avgOrderValue === 'number');
    assert.ok(typeof ov.json.tables[0].unbilledSubtotal === 'number');
    assert.ok(typeof ov.json.employees[0].resolvedRequests === 'number');
  } finally {
    await close();
  }
});

test('SQA 16: Smart Category Defaults (No Sauce/Spice on Mocktails & Drinks) & Custom Quick Search Filters', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const owner = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'owner', pin: '1111' },
    });
    assert.equal(owner.status, 200);
    const tok = owner.json.token;

    // 1. Mocktail created without customizations must NOT get Extra Sauce or Mild/Medium/Spicy
    const mocktail = await req(baseUrl, '/api/restaurants/rest_dawat/menu', {
      method: 'POST',
      headers: { 'x-staff-token': tok },
      body: { name: 'Virgin Mint Mojito', category: 'Mocktails', price: 180 },
    });
    assert.equal(mocktail.status, 201);
    assert.deepEqual(mocktail.json.item.customizations.addons, []);
    assert.ok(mocktail.json.item.customizations.spices.includes('Less Ice'));
    assert.ok(!mocktail.json.item.customizations.spices.includes('Spicy'));

    // 2. Dessert must get sweetness options and NO Extra Sauce
    const dessert = await req(baseUrl, '/api/restaurants/rest_dawat/menu', {
      method: 'POST',
      headers: { 'x-staff-token': tok },
      body: { name: 'Chocolate Mousse', category: 'Desserts', price: 220 },
    });
    assert.equal(dessert.status, 201);
    assert.deepEqual(dessert.json.item.customizations.addons, []);
    assert.ok(dessert.json.item.customizations.spices.includes('Less Sweet'));

    // 3. Chicken item still gets savory defaults
    const chicken = await req(baseUrl, '/api/restaurants/rest_dawat/menu', {
      method: 'POST',
      headers: { 'x-staff-token': tok },
      body: { name: 'Smoky Chicken Wings', category: 'Chicken Items', price: 290 },
    });
    assert.equal(chicken.status, 201);
    assert.ok(chicken.json.item.customizations.spices.includes('Spicy'));
    assert.ok(chicken.json.item.customizations.addons.some((a) => a.name === 'Extra Sauce'));

    // 4. Owner configures custom quick search filters & tags dishes with them
    const updSettings = await req(baseUrl, '/api/restaurants/rest_dawat/settings', {
      method: 'PATCH',
      headers: { 'x-staff-token': tok },
      body: { quickFilters: ['Vegetarian', 'Spicy', 'Sugar-Free', 'Kids Friendly'] },
    });
    assert.equal(updSettings.status, 200);
    assert.deepEqual(updSettings.json.restaurant.quickFilters, ['Vegetarian', 'Spicy', 'Sugar-Free', 'Kids Friendly']);

    const tagMojito = await req(baseUrl, `/api/restaurants/rest_dawat/menu/${mocktail.json.item.id}`, {
      method: 'PATCH',
      headers: { 'x-staff-token': tok },
      body: { tags: ['Sugar-Free', 'Kids Friendly'] },
    });
    assert.equal(tagMojito.status, 200);
    assert.deepEqual(tagMojito.json.item.tags, ['Sugar-Free', 'Kids Friendly']);

    // 5. Customer table state & bootstrap both expose custom quickFilters live
    const boot = await req(baseUrl, '/api/restaurants/rest_dawat/bootstrap?table=1');
    assert.deepEqual(boot.json.restaurant.quickFilters, ['Vegetarian', 'Spicy', 'Sugar-Free', 'Kids Friendly']);
    assert.deepEqual(boot.json.tableState.restaurantQuickFilters, ['Vegetarian', 'Spicy', 'Sugar-Free', 'Kids Friendly']);
  } finally {
    await close();
  }
});

test('SQA 17: Cash Bill Payment Automatically Notifies Waiter to Collect Cash from Table', async () => {
  const { baseUrl, close } = await startTestServer();
  const abort = new AbortController();
  try {
    const counter = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'counter', pin: '2222' },
    });
    const waiter = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { restaurantId: 'rest_dawat', role: 'waiter', pin: '4444' },
    });

    // Place order & request bill on Table 2
    const ord = await req(baseUrl, '/api/restaurants/rest_dawat/tables/2/orders', {
      method: 'POST',
      body: { items: [{ menuItemId: 'menu_d_fuchka', quantity: 2 }] },
    });
    assert.equal(ord.status, 201);
    const bReq = await req(baseUrl, '/api/restaurants/rest_dawat/tables/2/bill-request', { method: 'POST', body: {} });
    assert.equal(bReq.status, 201);
    const billId = bReq.json.bill.id;
    const sent = await req(baseUrl, `/api/restaurants/rest_dawat/bills/${billId}/send`, {
      method: 'POST',
      headers: { 'x-staff-token': counter.json.token },
      body: {},
    });
    assert.equal(sent.status, 200);

    // Connect SSE listener for waiter:created
    const sseRes = await fetch(`${baseUrl}/api/events?restaurantId=rest_dawat`, { signal: abort.signal });
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    await reader.read(); // connected

    // Customer pays by cash
    const payCash = await req(baseUrl, `/api/restaurants/rest_dawat/tables/2/bills/${billId}/pay`, {
      method: 'POST',
      body: { paymentMethod: 'cash' },
    });
    assert.equal(payCash.status, 200);
    assert.equal(payCash.json.waiterNotified, true);
    assert.equal(payCash.json.waiterRequest.requestType, 'payment_help');
    assert.ok(payCash.json.waiterRequest.message.includes('Collect cash payment'));
    assert.ok(payCash.json.waiterRequest.message.includes('Table 2'));

    let sseBuf = '';
    while (!sseBuf.includes('event: waiter:created')) {
      const next = await reader.read();
      if (next.done) break;
      sseBuf += decoder.decode(next.value);
    }
    assert.ok(sseBuf.includes('event: waiter:created'));
    assert.ok(sseBuf.includes('Collect cash payment'));

    // Waiter dashboard (using counter token since SQA 8 intentionally locks rest_dawat:waiter rate-limit bucket) shows pending cash-collection request
    const wDash = await req(baseUrl, '/api/restaurants/rest_dawat/staff/dashboard', {
      headers: { 'x-staff-token': counter.json.token },
    });
    assert.equal(wDash.status, 200);
    assert.ok(wDash.json.waiterRequests.some((w) => w.tableNumber === 2 && w.requestType === 'payment_help' && w.status === 'pending'));
  } finally {
    abort.abort();
    await close();
  }
});

test('SQA 18: New Dining Session Clears Past Orders for Customer, Order Handling Audit Stamps & Counter Shift Report', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Register a fresh restaurant to avoid any rate-limit lockout state from earlier tests
    const reg = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: {
        name: 'Session Audit Bistro',
        slug: 'session-audit',
        ownerName: 'Sadia Owner',
        ownerUsername: 'sadia.audit.owner',
        ownerPassword: 'Password123',
        counterUsername: 'sadia.audit.counter',
        counterPin: '2121',
        kitchenUsername: 'sadia.audit.kitchen',
        kitchenPin: '3131',
        waiterUsername: 'sadia.audit.waiter',
        waiterPin: '4141',
      },
    });
    assert.equal(reg.status, 201);
    const restId = reg.json.restaurant.id;
    const ownerTok = reg.json.token;

    const dish = await req(baseUrl, `/api/restaurants/${restId}/menu`, {
      method: 'POST',
      headers: { 'x-staff-token': ownerTok },
      body: { name: 'Audit Ramen', category: 'Main Courses', price: 300 },
    });
    assert.equal(dish.status, 201);
    const itemId = dish.json.item.id;

    const counter = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { username: 'sadia.audit.counter', password: '2121' },
    });
    const kitchen = await req(baseUrl, '/api/staff/login', {
      method: 'POST',
      body: { username: 'sadia.audit.kitchen', password: '3131' },
    });
    assert.equal(counter.status, 200);
    assert.equal(kitchen.status, 200);
    const counterTok = counter.json.token;
    const kitchenTok = kitchen.json.token;

    const boot = await req(baseUrl, `/api/restaurants/session-audit/bootstrap?table=1`);
    const tableTok = boot.json.tableToken;

    // 1. Place order #1 and decline it as Counter
    const ord1 = await req(baseUrl, `/api/restaurants/${restId}/tables/1/orders`, {
      method: 'POST',
      headers: { 'x-table-token': tableTok },
      body: { items: [{ menuItemId: itemId, quantity: 1 }], customerName: 'Guest A' },
    });
    assert.equal(ord1.status, 201);

    const rej = await req(baseUrl, `/api/restaurants/${restId}/orders/${ord1.json.order.id}/status`, {
      method: 'PATCH',
      headers: { 'x-staff-token': counterTok },
      body: { status: 'rejected', reason: 'Ingredient temporarily out of stock' },
    });
    assert.equal(rej.status, 200);
    assert.equal(rej.json.order.handledByRole, 'counter');
    assert.ok(rej.json.order.handledByName, 'Expected handledByName stamp');
    assert.ok(rej.json.order.handledAt, 'Expected handledAt timestamp');

    // Create and resolve a waiter request
    const wr = await req(baseUrl, `/api/restaurants/${restId}/tables/1/waiter-requests`, {
      method: 'POST',
      headers: { 'x-table-token': tableTok },
      body: { requestType: 'water', message: 'Cold water' },
    });
    assert.equal(wr.status, 201);
    const wrDone = await req(baseUrl, `/api/restaurants/${restId}/waiter-requests/${wr.json.request.id}`, {
      method: 'PATCH',
      headers: { 'x-staff-token': counterTok },
      body: { status: 'resolved' },
    });
    assert.equal(wrDone.status, 200);

    // Confirm customer still sees declined order before resetting session
    const beforeReset = await req(baseUrl, `/api/restaurants/${restId}/tables/1/state`, {
      headers: { 'x-table-token': tableTok },
    });
    assert.equal(beforeReset.json.orders.length, 1);
    assert.equal(beforeReset.json.waiterRequests.length, 1);

    // 2. Tampered token rejected on session/reset
    const badReset = await req(baseUrl, `/api/restaurants/${restId}/tables/1/session/reset`, {
      method: 'POST',
      headers: { 'x-table-token': 'invalid_tok' },
      body: {},
    });
    assert.equal(badReset.status, 403);

    // Wait a few ms so reset timestamp is strictly after declined order timestamp
    await new Promise((r) => setTimeout(r, 15));

    // Valid session reset removes past declined order & resolved waiter request from customer view
    const resetRes = await req(baseUrl, `/api/restaurants/${restId}/tables/1/session/reset`, {
      method: 'POST',
      headers: { 'x-table-token': tableTok },
      body: {},
    });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.json.tableState.orders.length, 0, 'Past declined order must be cleared from customer view');
    assert.equal(resetRes.json.tableState.waiterRequests.length, 0, 'Resolved waiter request must be cleared from customer view');

    // Counter & Owner MUST still see the full permanent history
    const dashAfter = await req(baseUrl, `/api/restaurants/${restId}/staff/dashboard`, {
      headers: { 'x-staff-token': counterTok },
    });
    assert.equal(dashAfter.json.orders.length, 1);
    assert.equal(dashAfter.json.orders[0].id, ord1.json.order.id);
    assert.equal(dashAfter.json.orders[0].handledByRole, 'counter');

    // 3. Place order #2, accept -> preparing -> ready -> served -> bill & pay via bKash
    const ord2 = await req(baseUrl, `/api/restaurants/${restId}/tables/1/orders`, {
      method: 'POST',
      headers: { 'x-table-token': tableTok },
      body: { items: [{ menuItemId: itemId, quantity: 2 }], customerName: 'Guest B' },
    });
    assert.equal(ord2.status, 201);
    const o2Id = ord2.json.order.id;

    await req(baseUrl, `/api/restaurants/${restId}/orders/${o2Id}/status`, {
      method: 'PATCH', headers: { 'x-staff-token': counterTok }, body: { status: 'accepted' },
    });
    await req(baseUrl, `/api/restaurants/${restId}/orders/${o2Id}/status`, {
      method: 'PATCH', headers: { 'x-staff-token': kitchenTok }, body: { status: 'preparing' },
    });
    await req(baseUrl, `/api/restaurants/${restId}/orders/${o2Id}/status`, {
      method: 'PATCH', headers: { 'x-staff-token': kitchenTok }, body: { status: 'ready' },
    });
    const served = await req(baseUrl, `/api/restaurants/${restId}/orders/${o2Id}/status`, {
      method: 'PATCH', headers: { 'x-staff-token': counterTok }, body: { status: 'completed' },
    });
    assert.equal(served.status, 200);
    assert.equal(served.json.order.handledByRole, 'counter');

    const bReq = await req(baseUrl, `/api/restaurants/${restId}/tables/1/bill-request`, {
      method: 'POST', headers: { 'x-table-token': tableTok }, body: {},
    });
    const billId = bReq.json.bill.id;
    await req(baseUrl, `/api/restaurants/${restId}/bills/${billId}/send`, {
      method: 'POST', headers: { 'x-staff-token': counterTok }, body: { discountAmount: 50 },
    });
    const paid = await req(baseUrl, `/api/restaurants/${restId}/tables/1/bills/${billId}/pay`, {
      method: 'POST', headers: { 'x-table-token': tableTok }, body: { paymentMethod: 'bkash' },
    });
    assert.equal(paid.status, 200);

    // 4. Counter shift report auth checks
    const today = new Date().toISOString().slice(0, 10);
    const repAnon = await req(baseUrl, `/api/restaurants/${restId}/counter/report?date=${today}`);
    assert.equal(repAnon.status, 401);
    const repKitchen = await req(baseUrl, `/api/restaurants/${restId}/counter/report?date=${today}`, {
      headers: { 'x-staff-token': kitchenTok },
    });
    assert.equal(repKitchen.status, 403);

    // Counter & Owner both access the report cleanly
    const repCounter = await req(baseUrl, `/api/restaurants/${restId}/counter/report?date=${today}`, {
      headers: { 'x-staff-token': counterTok },
    });
    assert.equal(repCounter.status, 200);
    assert.equal(repCounter.json.summary.totalOrders, 2);
    assert.equal(repCounter.json.summary.statusCounts.rejected, 1);
    assert.equal(repCounter.json.summary.statusCounts.completed, 1);
    assert.equal(repCounter.json.summary.paidBillsCount, 1);
    assert.equal(repCounter.json.summary.totalDiscount, 50);
    assert.equal(repCounter.json.paymentBreakdown.bkash.count, 1);
    assert.equal(repCounter.json.paidBills.length, 1);
    assert.ok(repCounter.json.orders.every((o) => o.createdAt && o.handledByName && o.handledAt));

    const repOwner = await req(baseUrl, `/api/restaurants/${restId}/counter/report?date=${today}`, {
      headers: { 'x-staff-token': ownerTok },
    });
    assert.equal(repOwner.status, 200);

    const csvRes = await fetch(`${baseUrl}/api/restaurants/${restId}/counter/report.csv?date=${today}`, {
      headers: { 'x-staff-token': counterTok },
    });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Counter Shift Report - Session Audit Bistro'));
    assert.ok(csvText.includes('Ingredient temporarily out of stock'));
    assert.ok(csvText.includes('sadia') || csvText.includes('Counter'));
  } finally {
    await close();
  }
});

test('SQA 19: Vercel SPA Fallback Rewrites & Staff Bootstrap Without Table 1', async () => {
  const { readFileSync } = await import('node:fs');
  const vercelCfg = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.ok(Array.isArray(vercelCfg.rewrites), 'vercel.json must define rewrites');
  assert.equal(vercelCfg.rewrites[0].source, '/api/(.*)');
  assert.equal(vercelCfg.rewrites[1].source, '/images/food/(.*)');
  const spaFallback = vercelCfg.rewrites[vercelCfg.rewrites.length - 1];
  assert.deepEqual(spaFallback, { source: '/(.*)', destination: '/index.html' });

  const { baseUrl, close } = await startTestServer();
  try {
    // Deep links served cleanly as SPA HTML
    for (const spaPath of ['/register', '/owner', '/staff', '/r/dawat-e-bangla?table=1&t=abc', '/r/dawat-e-bangla/owner']) {
      const pageRes = await fetch(`${baseUrl}${spaPath}`);
      assert.equal(pageRes.status, 200, `${spaPath} must return 200 HTML`);
      const html = await pageRes.text();
      assert.ok(html.includes('<div id="app">'), `${spaPath} must serve SPA shell`);
    }

    // Deleting Table 1 must not break bootstrap without a table param (used by /r/:slug/owner)
    const reg = await req(baseUrl, '/api/restaurants', {
      method: 'POST',
      body: { name: 'No Table One Grill', ownerName: 'Owner', tableCount: 2 },
    });
    assert.equal(reg.status, 201);
    const tbl1 = reg.json.tables.find((t) => t.tableNumber === 1);
    const delTbl = await req(baseUrl, `/api/restaurants/${reg.json.restaurant.id}/tables/${tbl1.id}`, {
      method: 'DELETE',
      headers: { 'x-staff-token': reg.json.token },
    });
    assert.equal(delTbl.status, 200);

    const bootNoTable = await req(baseUrl, `/api/restaurants/${reg.json.restaurant.slug}/bootstrap`);
    assert.equal(bootNoTable.status, 200);
    assert.equal(bootNoTable.json.tableState, null);
    assert.equal(bootNoTable.json.tables.length, 1);
  } finally {
    await close();
  }
});
