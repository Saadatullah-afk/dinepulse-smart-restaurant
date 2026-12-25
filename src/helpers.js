import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const TABLE_TOKEN_SECRET = process.env.DINEPULSE_SECRET || 'dinepulse-hmac-dev-key-2026';

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

export function hashPin(pin) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(String(pin), salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPin(pin, storedHash, legacyPlainPin = '') {
  const candidate = String(pin ?? '').trim();
  if (!candidate) return false;
  if (storedHash && storedHash.startsWith('scrypt:')) {
    const [, salt, hex] = storedHash.split(':');
    if (!salt || !hex) return false;
    const expected = Buffer.from(hex, 'hex');
    const actual = scryptSync(candidate, salt, 32);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
  if (!legacyPlainPin) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(String(legacyPlainPin), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function signTableToken(restaurantId, tableNumber) {
  return createHmac('sha256', TABLE_TOKEN_SECRET)
    .update(`${restaurantId}:${Number(tableNumber)}`)
    .digest('base64url')
    .slice(0, 16);
}

export function verifyTableToken(restaurantId, tableNumber, token) {
  if (!token || typeof token !== 'string') return false;
  const expected = signTableToken(restaurantId, tableNumber);
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export const VALID_WAITER_TYPES = new Set([
  'water', 'cutlery', 'cleaning', 'waiter', 'napkins', 'condiments', 'high_chair', 'takeaway', 'payment_help', 'other'
]);
export const VALID_PAYMENT_METHODS = new Set(['bkash', 'nagad', 'card', 'cash']);
export const VALID_GAME_TYPES = new Set(['trivia', 'memory', 'tictactoe']);

export function clampRate(raw, fallback, min = 0, max = 30) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return round2(Math.max(min, Math.min(max, n)));
}

export function defaultCustomizationsForCategory(category = 'Main Courses', basePrice = 0) {
  const cat = String(category || '').toLowerCase();
  const isDrink = cat.includes('drink') || cat.includes('mocktail') || cat.includes('juice') || cat.includes('shake') || cat.includes('beverage') || cat.includes('tea') || cat.includes('coffee') || cat.includes('smoothie');
  const isDessert = cat.includes('dessert') || cat.includes('sweet') || cat.includes('cake') || cat.includes('ice cream');
  const largeDelta = Math.round(Number(basePrice || 0) * 0.35);
  if (isDrink) {
    return {
      sizes: [{ name: 'Regular Glass', delta: 0 }, { name: 'Large Glass', delta: largeDelta }],
      spices: ['Regular Ice', 'Less Ice', 'No Ice'],
      addons: [],
    };
  }
  if (isDessert) {
    return {
      sizes: [{ name: 'Single', delta: 0 }, { name: 'Double', delta: largeDelta }],
      spices: ['Classic Sweet', 'Less Sweet'],
      addons: [],
    };
  }
  return {
    sizes: [{ name: 'Regular', delta: 0 }, { name: 'Large', delta: largeDelta }],
    spices: ['Mild', 'Medium', 'Spicy'],
    addons: [{ name: 'Extra Sauce', price: 35 }],
  };
}

export function sanitizeQuickFilters(raw) {
  if (!Array.isArray(raw)) return ['Vegetarian', 'Spicy'];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const clean = sanitizeText(String(item || ''), 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
}

export function sanitizeTags(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const clean = sanitizeText(String(item || ''), 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
}

export function sanitizeCustomizations(raw, basePrice = 0, category = 'Main Courses') {
  if (!raw || typeof raw !== 'object') {
    return defaultCustomizationsForCategory(category, basePrice);
  }
  const sizes = Array.isArray(raw.sizes)
    ? raw.sizes.slice(0, 10).map((s) => ({
        name: sanitizeText(s?.name || 'Regular', 40) || 'Regular',
        delta: round2(Math.max(0, Math.min(50000, Number(s?.delta) || 0))),
      }))
    : [];
  const spices = Array.isArray(raw.spices)
    ? raw.spices.slice(0, 10).map((sp) => sanitizeText(String(sp || ''), 40)).filter(Boolean)
    : [];
  const addons = Array.isArray(raw.addons)
    ? raw.addons.slice(0, 20).map((a) => ({
        name: sanitizeText(a?.name || '', 50),
        price: round2(Math.max(0, Math.min(50000, Number(a?.price) || 0))),
      })).filter((a) => a.name)
    : [];
  return { sizes, spices, addons };
}

export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function sanitizeText(val, maxLen = 200) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || `rest-${Date.now()}`;
}

export function normalizeUsername(raw) {
  return sanitizeText(String(raw || ''), 64).toLowerCase().replace(/\s+/g, '');
}

export function isValidUsername(u) {
  return /^[a-z0-9][a-z0-9._@-]{2,63}$/.test(u);
}

export function isValidCredential(raw) {
  const s = String(raw ?? '').trim();
  return s.length >= 4 && s.length <= 64;
}

export function sanitizeImageUrl(val, fallbackArtKey = 'plate') {
  const s = sanitizeText(val || '', 500);
  if (s && (/^https?:\/\//i.test(s) || /^\/images\//i.test(s) || /^\/api\/images\/[a-z0-9_-]+$/i.test(s))) {
    return s;
  }
  return `/images/food/${sanitizeText(fallbackArtKey, 24) || 'plate'}.jpg`;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export function detectImageMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
  return null;
}

export function parseDataUrlImage(dataUrl) {
  if (typeof dataUrl !== 'string') throw new HttpError(400, 'Please select a valid image file.');
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new HttpError(400, 'Only JPEG, PNG, WebP, or GIF image files are supported.');
  }
  const claimedMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(claimedMime)) {
    throw new HttpError(400, 'Unsupported image format.');
  }
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buf.length || buf.length > 5 * 1024 * 1024) {
    throw new HttpError(400, 'Image must be between 1 byte and 5 MB.');
  }
  const detected = detectImageMime(buf);
  if (!detected || !ALLOWED_IMAGE_MIMES.has(detected)) {
    throw new HttpError(400, 'The uploaded file is not a valid image.');
  }
  return { mimeType: detected, buffer: buf };
}

export async function readJsonBody(req, maxBytes = 1024 * 512) {
  if (req.body !== undefined) {
    if (typeof req.body === 'object' && req.body !== null && !Buffer.isBuffer(req.body)) {
      return req.body;
    }
    if (typeof req.body === 'string') {
      if (!req.body.trim()) return {};
      try { return JSON.parse(req.body); } catch { throw new HttpError(400, 'Invalid JSON body'); }
    }
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new HttpError(413, 'Request payload too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

export function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

export function parseMenuRow(row) {
  let customizations = { sizes: [], spices: [], addons: [] };
  try {
    customizations = JSON.parse(row.customizations_json || '{}');
  } catch {
    customizations = { sizes: [], spices: [], addons: [] };
  }
  let rawTags = [];
  try { rawTags = JSON.parse(row.tags_json || '[]'); } catch { rawTags = []; }
  const tags = sanitizeTags(rawTags);
  const tagLower = new Set(tags.map((x) => x.toLowerCase()));
  if (row.is_veg && !tagLower.has('vegetarian') && !tagLower.has('veg')) {
    tags.unshift('Vegetarian');
  }
  if (row.is_spicy && !tagLower.has('spicy')) {
    tags.push('Spicy');
  }
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    category: row.category,
    description: row.description,
    price: row.price,
    prepTimeMins: row.prep_time_mins,
    artKey: row.art_key,
    imageUrl: row.image_url || `/images/food/${row.art_key || 'plate'}.jpg`,
    isVeg: Boolean(row.is_veg),
    isSpicy: Boolean(row.is_spicy),
    isPopular: Boolean(row.is_popular),
    available: Boolean(row.available),
    tags,
    customizations: {
      sizes: Array.isArray(customizations.sizes) ? customizations.sizes : [],
      spices: Array.isArray(customizations.spices) ? customizations.spices : [],
      addons: Array.isArray(customizations.addons) ? customizations.addons : [],
    },
    createdAt: row.created_at,
  };
}

export function attachOrderItems(db, orders) {
  if (!orders.length) return [];
  const itemStmt = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`);
  return orders.map((o) => {
    const items = itemStmt.all(o.id).map((it) => {
      let addons = [];
      try { addons = JSON.parse(it.addons_json || '[]'); } catch { addons = []; }
      return {
        id: it.id, menuItemId: it.menu_item_id, itemName: it.item_name,
        unitPrice: it.unit_price, quantity: it.quantity,
        selectedSize: it.selected_size, selectedSpice: it.selected_spice,
        addons, addonTotal: it.addon_total, lineTotal: it.line_total, notes: it.notes,
      };
    });
    return {
      id: o.id, restaurantId: o.restaurant_id, tableId: o.table_id,
      tableNumber: o.table_number, customerName: o.customer_name,
      status: o.status, rejectionReason: o.rejection_reason,
      handledByName: o.handled_by_name || '',
      handledByRole: o.handled_by_role || '',
      handledAt: o.handled_at || '',
      subtotal: o.subtotal, notes: o.notes, billedId: o.billed_id,
      createdAt: o.created_at, updatedAt: o.updated_at, items,
    };
  });
}

export function formatBill(row, orders = []) {
  if (!row) return null;
  return {
    id: row.id, restaurantId: row.restaurant_id, tableId: row.table_id,
    tableNumber: row.table_number, status: row.status, subtotal: row.subtotal,
    vatRate: row.vat_rate, vatAmount: row.vat_amount,
    serviceChargeRate: row.service_charge_rate, serviceChargeAmount: row.service_charge_amount,
    discountAmount: row.discount_amount, totalAmount: row.total_amount,
    paymentMethod: row.payment_method, receiptNumber: row.receipt_number,
    notes: row.notes, createdAt: row.created_at, sentAt: row.sent_at, paidAt: row.paid_at,
    orders,
  };
}

export function formatRestaurant(r) {
  let quickFilters = ['Vegetarian', 'Spicy'];
  try {
    const parsed = JSON.parse(r.quick_filters_json || '["Vegetarian","Spicy"]');
    if (Array.isArray(parsed)) quickFilters = sanitizeQuickFilters(parsed);
  } catch {
    quickFilters = ['Vegetarian', 'Spicy'];
  }
  return {
    id: r.id, slug: r.slug, name: r.name, tagline: r.tagline,
    cuisine: r.cuisine, currency: r.currency, vatRate: r.vat_rate,
    serviceChargeRate: r.service_charge_rate, accentColor: r.accent_color,
    address: r.address || '', phone: r.phone || '',
    heroImage: r.hero_image || '', banglaQrImage: r.bangla_qr_image || '',
    quickFilters,
    isDemo: Boolean(r.is_demo),
    createdAt: r.created_at,
  };
}

export function buildBaseOrigin(req) {
  const host = req.headers.host || '127.0.0.1:3000';
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${proto}://${host}`;
}

export function createDbHelpers(db) {
  function getRestaurantOrThrow(slugOrId) {
    const row = db.prepare('SELECT * FROM restaurants WHERE id = ? OR slug = ?').get(slugOrId, slugOrId);
    if (!row) throw new HttpError(404, 'Restaurant not found');
    return row;
  }

  function getTableOrThrow(restaurantId, tableNumber) {
    const num = Number(tableNumber);
    if (!Number.isInteger(num) || num <= 0) throw new HttpError(400, 'Invalid table number');
    const row = db
      .prepare('SELECT * FROM restaurant_tables WHERE restaurant_id = ? AND table_number = ?')
      .get(restaurantId, num);
    if (!row) throw new HttpError(404, `Table ${num} not found in this restaurant`);
    return row;
  }

  function requireStaff(req, restaurantId, allowedRoles) {
    const cookies = parseCookies(req.headers.cookie);
    const token = req.headers['x-staff-token'] || cookies.dp_staff_token;
    if (!token || typeof token !== 'string') throw new HttpError(401, 'Staff authentication required');
    const session = db.prepare('SELECT * FROM staff_sessions WHERE token = ?').get(token);
    if (!session) throw new HttpError(401, 'Invalid or expired staff session');
    if (new Date(session.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM staff_sessions WHERE token = ?').run(token);
      throw new HttpError(401, 'Staff session expired');
    }
    if (restaurantId && session.restaurant_id !== restaurantId) throw new HttpError(403, 'Cross-restaurant access forbidden');
    const emp = db.prepare('SELECT * FROM employees WHERE id = ? AND restaurant_id = ?').get(session.employee_id, session.restaurant_id);
    if (!emp || !emp.on_duty) throw new HttpError(403, 'Staff member is no longer active or on duty');
    if (allowedRoles && !allowedRoles.includes(session.role)) {
      throw new HttpError(403, `Role '${session.role}' is not authorized for this action`);
    }
    return { ...session, employee: emp };
  }

  function assertTableTokenIfPresent(req, url, restaurantId, tableNumber) {
    const provided = url?.searchParams?.get('t') || req.headers['x-table-token'];
    if (provided && !verifyTableToken(restaurantId, tableNumber, String(provided))) {
      throw new HttpError(403, 'Invalid or tampered table QR token');
    }
  }

  function requireValidTableToken(req, url, restaurantId, tableNumber) {
    const provided = url?.searchParams?.get('t') || req.headers['x-table-token'];
    if (!provided || !verifyTableToken(restaurantId, tableNumber, String(provided))) {
      throw new HttpError(403, 'Valid table QR code required to access this restaurant menu.');
    }
  }

  function getTableCart(restaurantId, tableId) {
    const rows = db.prepare(`
      SELECT c.*, m.available AS live_available, m.price AS live_base_price, m.customizations_json AS live_cust_json
      FROM table_cart_items c
      LEFT JOIN menu_items m ON m.id = c.menu_item_id AND m.restaurant_id = c.restaurant_id
      WHERE c.restaurant_id = ? AND c.table_id = ?
      ORDER BY c.created_at ASC
    `).all(restaurantId, tableId);

    const items = rows.map((r) => {
      let addons = [];
      try { addons = JSON.parse(r.addons_json || '[]'); } catch { addons = []; }
      const available = Boolean(r.live_available);
      const lineTotal = round2((Number(r.unit_price) + Number(r.addon_total || 0)) * Number(r.quantity));
      return {
        id: r.id,
        menuItemId: r.menu_item_id,
        name: r.item_name,
        unitPrice: r.unit_price,
        addonTotal: r.addon_total,
        unitTotal: round2(Number(r.unit_price) + Number(r.addon_total || 0)),
        sizeName: r.selected_size,
        spice: r.selected_spice,
        addons: addons.map((a) => (typeof a === 'string' ? a : a.name)),
        addonObjects: addons,
        qty: r.quantity,
        notes: r.notes,
        addedBy: r.added_by,
        available,
        lineTotal,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    const itemCount = items.reduce((s, it) => s + it.qty, 0);
    const subtotal = round2(items.reduce((s, it) => s + it.lineTotal, 0));
    return { items, itemCount, subtotal };
  }

  function getTableState(restaurantRow, tableRow, receiptId = null) {
    const resetAt = tableRow.session_reset_at || '';
    const activeOrdersRaw = resetAt
      ? db
          .prepare(`SELECT * FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND (created_at > ? OR status IN ('pending_approval','accepted','preparing','ready')) ORDER BY created_at DESC`)
          .all(restaurantRow.id, tableRow.id, resetAt)
      : db
          .prepare(`SELECT * FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL ORDER BY created_at DESC`)
          .all(restaurantRow.id, tableRow.id);
    const openBillRow = db
      .prepare(`SELECT * FROM bills WHERE restaurant_id = ? AND table_id = ? AND status IN ('requested', 'sent') ORDER BY created_at DESC LIMIT 1`)
      .get(restaurantRow.id, tableRow.id);
    const billOrdersRaw = openBillRow
      ? db.prepare(`SELECT * FROM orders WHERE billed_id = ? ORDER BY created_at ASC`).all(openBillRow.id)
      : [];

    const seen = new Set();
    const combinedOrders = [];
    for (const o of [...activeOrdersRaw, ...billOrdersRaw]) {
      if (!seen.has(o.id)) {
        seen.add(o.id);
        combinedOrders.push(o);
      }
    }
    combinedOrders.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const waiterRequests = (resetAt
      ? db
          .prepare(`SELECT * FROM waiter_requests WHERE restaurant_id = ? AND table_id = ? AND (created_at > ? OR status != 'resolved') ORDER BY created_at DESC LIMIT 15`)
          .all(restaurantRow.id, tableRow.id, resetAt)
      : db
          .prepare(`SELECT * FROM waiter_requests WHERE restaurant_id = ? AND table_id = ? ORDER BY created_at DESC LIMIT 15`)
          .all(restaurantRow.id, tableRow.id)
    ).map((w) => ({
        id: w.id, restaurantId: w.restaurant_id, tableId: w.table_id,
        tableNumber: w.table_number, requestType: w.request_type, message: w.message,
        status: w.status, assignedEmployeeName: w.assigned_employee_name,
        createdAt: w.created_at, updatedAt: w.updated_at,
      }));

    const unbilledActive = activeOrdersRaw.filter((o) => o.status !== 'rejected');
    const unbilledSubtotal = round2(unbilledActive.reduce((s, o) => s + o.subtotal, 0));
    const estVat = round2((unbilledSubtotal * restaurantRow.vat_rate) / 100);
    const estService = round2((unbilledSubtotal * restaurantRow.service_charge_rate) / 100);

    let paidReceipt = null;
    if (receiptId) {
      const rBill = db
        .prepare(`SELECT * FROM bills WHERE id = ? AND restaurant_id = ? AND table_id = ? AND status = 'paid'`)
        .get(receiptId, restaurantRow.id, tableRow.id);
      if (rBill) {
        const rOrders = attachOrderItems(db, db.prepare('SELECT * FROM orders WHERE billed_id = ? ORDER BY created_at ASC').all(rBill.id));
        paidReceipt = formatBill(rBill, rOrders);
      }
    }

    return {
      table: {
        id: tableRow.id, tableNumber: tableRow.table_number,
        label: tableRow.label, capacity: tableRow.capacity, status: tableRow.status,
      },
      orders: attachOrderItems(db, combinedOrders),
      waiterRequests,
      runningTab: {
        orderCount: unbilledActive.length,
        subtotal: unbilledSubtotal,
        vatRate: restaurantRow.vat_rate,
        vatAmount: estVat,
        serviceChargeRate: restaurantRow.service_charge_rate,
        serviceChargeAmount: estService,
        estimatedTotal: round2(unbilledSubtotal + estVat + estService),
      },
      openBill: openBillRow ? formatBill(openBillRow, attachOrderItems(db, billOrdersRaw)) : null,
      paidReceipt,
      cart: getTableCart(restaurantRow.id, tableRow.id),
      restaurantBanglaQr: restaurantRow.bangla_qr_image || '',
      restaurantQuickFilters: formatRestaurant(restaurantRow).quickFilters,
    };
  }

  function getLeaderboard(restaurantId) {
    const topScores = db
      .prepare(`SELECT id, table_number, player_name, game_type, score, details, created_at FROM game_scores WHERE restaurant_id = ? ORDER BY score DESC, created_at DESC LIMIT 15`)
      .all(restaurantId)
      .map((s) => ({
        id: s.id, tableNumber: s.table_number, playerName: s.player_name,
        gameType: s.game_type, score: s.score, details: s.details, createdAt: s.created_at,
      }));
    const tableStandings = db
      .prepare(`SELECT table_number, SUM(score) AS total_score, COUNT(*) AS games_played, MAX(score) AS best_score FROM game_scores WHERE restaurant_id = ? GROUP BY table_number ORDER BY total_score DESC LIMIT 10`)
      .all(restaurantId)
      .map((t) => ({
        tableNumber: t.table_number, totalScore: t.total_score,
        gamesPlayed: t.games_played, bestScore: t.best_score,
      }));
    return { topScores, tableStandings };
  }

  function computeBillTotals(restaurantRow, ordersList, discountAmount = 0) {
    const subtotal = round2(ordersList.reduce((acc, o) => acc + Number(o.subtotal || 0), 0));
    const vatAmount = round2((subtotal * restaurantRow.vat_rate) / 100);
    const serviceChargeAmount = round2((subtotal * restaurantRow.service_charge_rate) / 100);
    const safeDiscount = round2(Math.max(0, Math.min(Number(discountAmount) || 0, subtotal)));
    return {
      subtotal, vatRate: restaurantRow.vat_rate, vatAmount,
      serviceChargeRate: restaurantRow.service_charge_rate, serviceChargeAmount,
      discountAmount: safeDiscount,
      totalAmount: round2(Math.max(0, subtotal + vatAmount + serviceChargeAmount - safeDiscount)),
    };
  }

  function syncTableOccupancy(restaurantId, tableId) {
    const unpaidOrders = db
      .prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND status != 'rejected'`)
      .get(restaurantId, tableId).cnt;
    const openBill = db
      .prepare(`SELECT status FROM bills WHERE restaurant_id = ? AND table_id = ? AND status IN ('requested', 'sent') ORDER BY created_at DESC LIMIT 1`)
      .get(restaurantId, tableId);
    let nextStatus = 'available';
    if (openBill) nextStatus = openBill.status === 'sent' ? 'bill_sent' : 'bill_requested';
    else if (unpaidOrders > 0) nextStatus = 'occupied';
    db.prepare('UPDATE restaurant_tables SET status = ? WHERE id = ?').run(nextStatus, tableId);
    return nextStatus;
  }

  return {
    getRestaurantOrThrow, getTableOrThrow, requireStaff, assertTableTokenIfPresent, requireValidTableToken,
    getTableState, getTableCart, getLeaderboard, computeBillTotals, syncTableOccupancy,
  };
}
