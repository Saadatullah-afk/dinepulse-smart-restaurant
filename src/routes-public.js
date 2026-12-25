import { randomUUID } from 'node:crypto';
import { generateQrSvg } from './qr.js';
import {
  HttpError, sanitizeText, sanitizeImageUrl, slugify, normalizeUsername, isValidUsername, isValidCredential,
  clampRate, readJsonBody, sendJson, parseMenuRow, formatRestaurant, hashPin, verifyPin, signTableToken,
  parseCookies, buildBaseOrigin, parseDataUrlImage,
} from './helpers.js';

const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;

export async function handlePublicRoutes(req, res, url, ctx) {
  const { db, h, sseClients } = ctx;
  const path = url.pathname;
  const method = req.method;

  if (method === 'GET' && path === '/api/health') {
    return sendJson(res, 200, { ok: true, timestamp: new Date().toISOString() });
  }

  if (method === 'GET' && path === '/api/events') {
    const restaurantId = url.searchParams.get('restaurantId');
    if (!restaurantId) throw new HttpError(400, 'restaurantId query param required');
    const rest = h.getRestaurantOrThrow(restaurantId);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    if (process.env.VERCEL) {
      res.write(`event: connected\nretry: 5000\ndata: ${JSON.stringify({ restaurantId: rest.id, serverless: true })}\n\n`);
      return res.end();
    }
    res.write(`event: connected\ndata: ${JSON.stringify({ restaurantId: rest.id })}\n\n`);

    if (!sseClients.has(rest.id)) sseClients.set(rest.id, new Set());
    sseClients.get(rest.id).add(res);

    const heartbeat = setInterval(() => {
      try { res.write(`: heartbeat\n\n`); } catch { clearInterval(heartbeat); }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.get(rest.id)?.delete(res);
    });
    return true;
  }

  if (method === 'GET' && path === '/api/restaurants') {
    const rows = db.prepare('SELECT * FROM restaurants ORDER BY name ASC').all();
    const restaurants = rows.map((r) => {
      const tableCount = db.prepare('SELECT COUNT(*) AS c FROM restaurant_tables WHERE restaurant_id = ?').get(r.id).c;
      const menuCount = db.prepare('SELECT COUNT(*) AS c FROM menu_items WHERE restaurant_id = ?').get(r.id).c;
      return {
        id: r.id,
        slug: r.slug,
        name: r.name,
        cuisine: r.cuisine,
        currency: r.currency,
        accentColor: r.accent_color,
        tableCount,
        menuCount,
      };
    });
    return sendJson(res, 200, { restaurants });
  }

  if (method === 'POST' && path === '/api/restaurants') {
    const body = await readJsonBody(req, 7 * 1024 * 1024);
    const name = sanitizeText(body.name, 80);
    if (name.length < 2) throw new HttpError(400, 'Restaurant name must be at least 2 characters');

    const tagline = sanitizeText(body.tagline || 'Smart Table Dining', 120);
    const cuisine = sanitizeText(body.cuisine || 'Multi-Cuisine', 60);
    const address = sanitizeText(body.address || '', 180);
    const phone = sanitizeText(body.phone || '', 40);
    const currency = sanitizeText(body.currency || '৳', 5) || '৳';
    const vatRate = clampRate(body.vatRate, 5, 0, 30);
    const serviceChargeRate = clampRate(body.serviceChargeRate, 10, 0, 25);
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(body.accentColor || '') ? body.accentColor : '#E85D26';
    const heroImage = sanitizeImageUrl(body.heroImage || '/images/food/hero_dawat.jpg', 'plate');
    const ownerName = sanitizeText(body.ownerName || 'Restaurant Owner', 60) || 'Restaurant Owner';

    const validateSecret = (raw, label, fallback) => {
      if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
      const s = String(raw).trim();
      if (!isValidCredential(s)) throw new HttpError(400, `${label} PIN/Password must be 4 to 64 characters`);
      return s;
    };

    const ownerPin = validateSecret(body.ownerPassword ?? body.ownerPin, 'Owner', '1111');
    const counterPin = validateSecret(body.counterPassword ?? body.counterPin, 'Counter', '2222');
    const kitchenPin = validateSecret(body.kitchenPassword ?? body.kitchenPin, 'Kitchen', '3333');
    const waiterPin = validateSecret(body.waiterPassword ?? body.waiterPin, 'Waiter', '4444');
    const parsedTables = Number.parseInt(body.tableCount ?? 4, 10);
    const tableCount = Math.max(1, Math.min(100, Number.isFinite(parsedTables) ? parsedTables : 4));

    const id = `rest_${randomUUID().slice(0, 8)}`;
    const requestedSlug = body.slug ? slugify(sanitizeText(body.slug, 60)) : slugify(name);
    let slug = requestedSlug;
    if (db.prepare('SELECT id FROM restaurants WHERE slug = ?').get(slug)) {
      if (body.slug) {
        throw new HttpError(409, `Restaurant URL code '${slug}' is already taken. Please choose another.`);
      }
      slug = `${slug}-${randomUUID().slice(0, 4)}`;
    }

    const resolveUsername = (raw, role) => {
      const candidate = raw ? normalizeUsername(raw) : `${slug}.${role}`;
      if (!isValidUsername(candidate)) {
        throw new HttpError(400, `Invalid ${role} username '${candidate}'. Use 3-64 letters, numbers, dots, underscores, @, or hyphens.`);
      }
      return candidate;
    };
    const ownerUsername = resolveUsername(body.ownerUsername, 'owner');
    const counterUsername = resolveUsername(body.counterUsername, 'counter');
    const kitchenUsername = resolveUsername(body.kitchenUsername, 'kitchen');
    const waiterUsername = resolveUsername(body.waiterUsername, 'waiter');

    const roleUsernames = [ownerUsername, counterUsername, kitchenUsername, waiterUsername];
    if (new Set(roleUsernames).size !== roleUsernames.length) {
      throw new HttpError(400, 'Each staff role (Owner, Counter, Kitchen, Waiter) must have a different username.');
    }
    const checkUserStmt = db.prepare('SELECT id FROM employees WHERE LOWER(username) = ?');
    for (const u of roleUsernames) {
      if (checkUserStmt.get(u)) {
        throw new HttpError(409, `Username '${u}' is already taken. Please choose a different username.`);
      }
    }

    const now = new Date().toISOString();
    const createdTables = [];

    let banglaQrParsed = null;
    let banglaQrImageUrl = '';
    if (body.banglaQrDataUrl) {
      banglaQrParsed = parseDataUrlImage(body.banglaQrDataUrl);
      banglaQrImageUrl = `/api/images/img_${randomUUID().slice(0, 12)}`;
    } else if (typeof body.banglaQrImage === 'string' && body.banglaQrImage.trim()) {
      banglaQrImageUrl = sanitizeImageUrl(body.banglaQrImage, '');
    }

    const ownerEmpId = `emp_${randomUUID().slice(0, 8)}`;
    const ownerToken = randomUUID();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO restaurants (id, slug, name, tagline, cuisine, currency, vat_rate, service_charge_rate, accent_color, address, phone, hero_image, bangla_qr_image, is_demo, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(id, slug, name, tagline, cuisine, currency, vatRate, serviceChargeRate, accentColor, address, phone, heroImage, banglaQrImageUrl, now);

      if (banglaQrParsed && banglaQrImageUrl.startsWith('/api/images/')) {
        const imgId = banglaQrImageUrl.slice('/api/images/'.length);
        db.prepare('INSERT INTO menu_images (id, restaurant_id, mime_type, data, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(imgId, id, banglaQrParsed.mimeType, banglaQrParsed.buffer, now);
      }

      const insTable = db.prepare(`
        INSERT INTO restaurant_tables (id, restaurant_id, table_number, label, capacity, status, created_at)
        VALUES (?, ?, ?, ?, ?, 'available', ?)
      `);
      for (let i = 1; i <= tableCount; i++) {
        const tid = `tbl_${randomUUID().slice(0, 8)}`;
        const label = `Table ${i}`;
        insTable.run(tid, id, i, label, 4, now);
        createdTables.push({ id: tid, tableNumber: i, label, capacity: 4, status: 'available' });
      }

      const insEmp = db.prepare(`
        INSERT INTO employees (id, restaurant_id, name, username, role, pin, pin_hash, on_duty, created_at)
        VALUES (?, ?, ?, ?, ?, '', ?, 1, ?)
      `);
      insEmp.run(ownerEmpId, id, ownerName, ownerUsername, 'owner', hashPin(ownerPin), now);
      insEmp.run(`emp_${randomUUID().slice(0, 8)}`, id, 'Counter Desk', counterUsername, 'counter', hashPin(counterPin), now);
      insEmp.run(`emp_${randomUUID().slice(0, 8)}`, id, 'Head Chef', kitchenUsername, 'kitchen', hashPin(kitchenPin), now);
      insEmp.run(`emp_${randomUUID().slice(0, 8)}`, id, 'Floor Waiter', waiterUsername, 'waiter', hashPin(waiterPin), now);

      db.prepare(`
        INSERT INTO staff_sessions (token, restaurant_id, employee_id, role, name, created_at, expires_at)
        VALUES (?, ?, ?, 'owner', ?, ?, ?)
      `).run(ownerToken, id, ownerEmpId, ownerName, now, expiresAt);

      db.prepare(`
        INSERT INTO menu_items (id, restaurant_id, name, category, description, price, prep_time_mins, art_key, image_url, is_veg, is_spicy, is_popular, available, customizations_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, 1, ?, ?)
      `).run(
        `menu_${randomUUID().slice(0, 8)}`, id, `${name} Signature Platter`, 'Mains',
        'House specialty platter crafted fresh to order.', 350, 15, 'plate', '/images/food/plate.jpg',
        JSON.stringify({
          sizes: [{ name: 'Regular', delta: 0 }, { name: 'Large', delta: 120 }],
          spices: ['Mild', 'Medium', 'Spicy'],
          addons: [{ name: 'Extra Sauce', price: 30 }],
        }),
        now
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const origin = buildBaseOrigin(req);
    const created = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(id);
    const tablesWithQr = createdTables.map((t) => {
      const tok = signTableToken(id, t.tableNumber);
      return {
        ...t,
        signedUrl: `${origin}/r/${encodeURIComponent(slug)}?table=${t.tableNumber}&t=${encodeURIComponent(tok)}`,
        qrSvgUrl: `/api/restaurants/${encodeURIComponent(id)}/qr/${t.tableNumber}.svg`,
      };
    });

    const secureFlag = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `dp_staff_token=${encodeURIComponent(ownerToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureFlag}`);

    return sendJson(res, 201, {
      restaurant: formatRestaurant(created),
      token: ownerToken,
      employee: { id: ownerEmpId, restaurantId: id, name: ownerName, username: ownerUsername, role: 'owner' },
      defaultPins: { owner: ownerPin, counter: counterPin, kitchen: kitchenPin, waiter: waiterPin },
      usernames: { owner: ownerUsername, counter: counterUsername, kitchen: kitchenUsername, waiter: waiterUsername },
      tables: tablesWithQr,
      accessLinks: {
        staffLoginUrl: `${origin}/r/${encodeURIComponent(slug)}/staff`,
        ownerLoginUrl: `${origin}/r/${encodeURIComponent(slug)}/owner`,
        counterLoginUrl: `${origin}/r/${encodeURIComponent(slug)}/counter`,
        kitchenLoginUrl: `${origin}/r/${encodeURIComponent(slug)}/kitchen`,
        waiterLoginUrl: `${origin}/r/${encodeURIComponent(slug)}/waiter`,
      },
    });
  }

  const qrMatch = path.match(/^\/api\/restaurants\/([^/]+)\/qr\/(\d+)\.svg$/);
  if (method === 'GET' && qrMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(qrMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);
    const tbl = h.getTableOrThrow(rest.id, qrMatch[2]);
    const host = req.headers.host || 'localhost:3000';
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const tok = signTableToken(rest.id, tbl.table_number);
    const targetUrl = `${proto}://${host}/r/${encodeURIComponent(rest.slug)}?table=${tbl.table_number}&t=${encodeURIComponent(tok)}`;
    const svg = generateQrSvg(targetUrl, { size: 220, fg: '#1E1B18', bg: '#FFFFFF' });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(svg);
  }

  const bootMatch = path.match(/^\/api\/restaurants\/([^/]+)\/bootstrap$/);
  if (method === 'GET' && bootMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(bootMatch[1]));
    const strictQr = url.searchParams.get('strictQr') === '1';
    const tableNumParam = url.searchParams.get('table');
    const receiptIdParam = url.searchParams.get('receiptId');
    const origin = buildBaseOrigin(req);

    if (strictQr) {
      if (!tableNumParam) {
        throw new HttpError(403, 'Valid table QR code required to access this restaurant menu.');
      }
      const strictTbl = h.getTableOrThrow(rest.id, tableNumParam);
      h.requireValidTableToken(req, url, rest.id, strictTbl.table_number);
    }

    const tablesRaw = db
      .prepare('SELECT id, table_number, label, capacity, status FROM restaurant_tables WHERE restaurant_id = ? ORDER BY table_number ASC')
      .all(rest.id);

    const tables = tablesRaw.map((t) => ({
      id: t.id, tableNumber: t.table_number, label: t.label, capacity: t.capacity, status: t.status,
    }));

    const menu = db
      .prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY category ASC, is_popular DESC, name ASC')
      .all(rest.id)
      .map(parseMenuRow);

    let tableState = null;
    let tableToken = null;
    if (tableNumParam) {
      const tbl = h.getTableOrThrow(rest.id, tableNumParam);
      h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
      tableState = h.getTableState(rest, tbl, receiptIdParam);
      if (!strictQr || url.searchParams.get('t') || req.headers['x-table-token']) {
        tableToken = signTableToken(rest.id, tbl.table_number);
      }
    }

    return sendJson(res, 200, {
      restaurant: formatRestaurant(rest),
      tables: strictQr ? [] : tables,
      menu,
      tableState,
      tableToken,
      leaderboard: h.getLeaderboard(rest.id),
    });
  }

  if (method === 'GET' && path === '/api/staff/me') {
    const session = h.requireStaff(req, null, null);
    const rest = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(session.restaurant_id);
    const empRow = db.prepare('SELECT username FROM employees WHERE id = ?').get(session.employee_id);
    return sendJson(res, 200, {
      employee: {
        id: session.employee_id,
        restaurantId: session.restaurant_id,
        name: session.name,
        username: empRow?.username || '',
        role: session.role,
      },
      restaurant: rest ? formatRestaurant(rest) : null,
    });
  }

  if (method === 'POST' && path === '/api/staff/login') {
    const body = await readJsonBody(req);
    const rawUsername = body.username !== undefined ? normalizeUsername(body.username) : '';
    const secret = String(body.password ?? body.pin ?? '').trim();
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'local';

    // Primary multi-tenant login: Username + PIN/Password (no restaurant dropdown needed)
    if (rawUsername) {
      if (!secret) throw new HttpError(400, 'Please enter your PIN or password.');
      const rateKey = `${ip}:u:${rawUsername}`;
      const rec = loginAttempts.get(rateKey);
      if (rec && rec.lockedUntil > Date.now()) {
        const retryAfterSecs = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
        throw new HttpError(429, `Too many failed attempts. Try again in ${retryAfterSecs}s.`, { retryAfterSecs });
      }

      const emp = db.prepare('SELECT * FROM employees WHERE LOWER(username) = ?').get(rawUsername);
      const valid = emp && emp.on_duty && verifyPin(secret, emp.pin_hash, emp.pin);
      if (emp && body.restaurantId && emp.restaurant_id !== body.restaurantId) {
        const targetRest = h.getRestaurantOrThrow(body.restaurantId);
        if (emp.restaurant_id !== targetRest.id) {
          throw new HttpError(401, 'Invalid username or PIN/password.');
        }
      }

      if (!valid) {
        const count = (rec && rec.lockedUntil <= Date.now() ? rec.count : 0) + 1;
        const lockedUntil = count >= MAX_LOGIN_ATTEMPTS ? Date.now() + LOCK_MS : 0;
        loginAttempts.set(rateKey, { count: lockedUntil ? 0 : count, lockedUntil });
        const remaining = Math.max(0, MAX_LOGIN_ATTEMPTS - count);
        throw new HttpError(
          lockedUntil ? 429 : 401,
          lockedUntil
            ? 'Account temporarily locked for 5 minutes due to repeated failed attempts.'
            : emp && !emp.on_duty
            ? 'This staff account is currently off-duty. Contact the restaurant owner.'
            : `Invalid username or PIN/password. ${remaining} attempt(s) remaining.`,
          { remainingAttempts: remaining }
        );
      }

      loginAttempts.delete(rateKey);
      const rest = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(emp.restaurant_id);
      const token = randomUUID();
      const now = new Date();
      const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      db.prepare(`
        INSERT INTO staff_sessions (token, restaurant_id, employee_id, role, name, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(token, rest.id, emp.id, emp.role, emp.name, now.toISOString(), expires.toISOString());

      const secureFlag = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      res.setHeader('Set-Cookie', `dp_staff_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureFlag}`);
      return sendJson(res, 200, {
        token,
        employee: { id: emp.id, restaurantId: rest.id, name: emp.name, username: emp.username, role: emp.role },
        restaurant: formatRestaurant(rest),
      });
    }

    // Legacy role+restaurantId login fallback for existing API clients/tests
    const rest = h.getRestaurantOrThrow(body.restaurantId || '');
    const role = sanitizeText(body.role, 20);
    const pin = secret;
    if (!['owner', 'counter', 'kitchen', 'waiter'].includes(role)) {
      throw new HttpError(400, 'Please enter your username and PIN/password.');
    }

    const rateKey = `${ip}:${rest.id}:${role}`;
    const rec = loginAttempts.get(rateKey);
    if (rec && rec.lockedUntil > Date.now()) {
      const retryAfterSecs = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
      throw new HttpError(429, `Too many failed PIN attempts. Try again in ${retryAfterSecs}s.`, { retryAfterSecs });
    }

    const candidates = db
      .prepare('SELECT * FROM employees WHERE restaurant_id = ? AND role = ? AND on_duty = 1')
      .all(rest.id, role);
    const emp = candidates.find((c) => verifyPin(pin, c.pin_hash, c.pin));

    if (!emp) {
      const count = (rec && rec.lockedUntil <= Date.now() ? rec.count : 0) + 1;
      const lockedUntil = count >= MAX_LOGIN_ATTEMPTS ? Date.now() + LOCK_MS : 0;
      loginAttempts.set(rateKey, { count: lockedUntil ? 0 : count, lockedUntil });
      const remaining = Math.max(0, MAX_LOGIN_ATTEMPTS - count);
      throw new HttpError(
        lockedUntil ? 429 : 401,
        lockedUntil
          ? 'Account temporarily locked for 5 minutes due to repeated failed attempts.'
          : `Invalid PIN for ${role}. ${remaining} attempt(s) remaining.`,
        { remainingAttempts: remaining }
      );
    }

    loginAttempts.delete(rateKey);
    const token = randomUUID();
    const now = new Date();
    const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    db.prepare(`
      INSERT INTO staff_sessions (token, restaurant_id, employee_id, role, name, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(token, rest.id, emp.id, emp.role, emp.name, now.toISOString(), expires.toISOString());

    const secureFlag = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `dp_staff_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureFlag}`);
    return sendJson(res, 200, {
      token,
      employee: { id: emp.id, restaurantId: rest.id, name: emp.name, username: emp.username, role: emp.role },
      restaurant: formatRestaurant(rest),
    });
  }

  if (method === 'POST' && path === '/api/staff/logout') {
    const cookies = parseCookies(req.headers.cookie);
    const token = req.headers['x-staff-token'] || cookies.dp_staff_token;
    if (token) db.prepare('DELETE FROM staff_sessions WHERE token = ?').run(String(token));
    res.setHeader('Set-Cookie', 'dp_staff_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return sendJson(res, 200, { ok: true });
  }

  return false;
}
