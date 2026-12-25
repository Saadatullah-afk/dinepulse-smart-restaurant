import { randomUUID } from 'node:crypto';
import {
  HttpError, round2, sanitizeText, sanitizeImageUrl, sanitizeCustomizations, sanitizeQuickFilters, sanitizeTags, clampRate,
  normalizeUsername, isValidUsername, isValidCredential,
  readJsonBody, sendJson, parseMenuRow, attachOrderItems, formatBill, formatRestaurant, hashPin, signTableToken,
  buildBaseOrigin, parseDataUrlImage,
} from './helpers.js';

export async function handleOwnerRoutes(req, res, url, ctx) {
  const { db, h, broadcast } = ctx;
  const path = url.pathname;
  const method = req.method;

  const ownerOverviewMatch = path.match(/^\/api\/restaurants\/([^/]+)\/owner\/overview$/);
  if (method === 'GET' && ownerOverviewMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(ownerOverviewMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);

    const revenueRow = db.prepare(`SELECT COALESCE(SUM(total_amount), 0) AS revenue, COUNT(*) AS paid_count FROM bills WHERE restaurant_id = ? AND status = 'paid'`).get(rest.id);
    const statusCountsRows = db.prepare(`SELECT status, COUNT(*) AS cnt FROM orders WHERE restaurant_id = ? GROUP BY status`).all(rest.id);
    const orderStatusCounts = {};
    for (const row of statusCountsRows) orderStatusCounts[row.status] = row.cnt;
    const pendingApprovalCount = orderStatusCounts.pending_approval || 0;
    const acceptedCount = orderStatusCounts.accepted || 0;
    const preparingCount = orderStatusCounts.preparing || 0;
    const readyCount = orderStatusCounts.ready || 0;
    const completedOrdersCount = orderStatusCounts.completed || 0;
    const rejectedOrdersCount = orderStatusCounts.rejected || 0;
    const activeOrdersCount = pendingApprovalCount + acceptedCount + preparingCount + readyCount;
    const totalOrdersCount = activeOrdersCount + completedOrdersCount;
    const avgOrderRow = db.prepare(`SELECT COALESCE(AVG(subtotal), 0) AS avg_val FROM orders WHERE restaurant_id = ? AND status != 'rejected'`).get(rest.id);
    const avgRatingRow = db.prepare(`SELECT COALESCE(AVG(rating), 0) AS avg_rating, COUNT(*) AS cnt FROM feedback WHERE restaurant_id = ?`).get(rest.id);
    const activeWaiterRequestsCount = db.prepare(`SELECT COUNT(*) AS cnt FROM waiter_requests WHERE restaurant_id = ? AND status != 'resolved'`).get(rest.id).cnt;
    const resolvedWaiterRequestsCount = db.prepare(`SELECT COUNT(*) AS cnt FROM waiter_requests WHERE restaurant_id = ? AND status = 'resolved'`).get(rest.id).cnt;
    const openBillsCount = db.prepare(`SELECT COUNT(*) AS cnt FROM bills WHERE restaurant_id = ? AND status IN ('requested', 'sent')`).get(rest.id).cnt;

    const paymentBreakdown = {
      bkash: { count: 0, total: 0 },
      nagad: { count: 0, total: 0 },
      card: { count: 0, total: 0 },
      cash: { count: 0, total: 0 },
    };
    const payRows = db.prepare(`
      SELECT payment_method, COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS total
      FROM bills WHERE restaurant_id = ? AND status = 'paid' GROUP BY payment_method
    `).all(rest.id);
    for (const pr of payRows) {
      if (pr.payment_method && paymentBreakdown[pr.payment_method]) {
        paymentBreakdown[pr.payment_method] = { count: pr.cnt, total: round2(pr.total) };
      }
    }

    const topItems = db.prepare(`
      SELECT oi.item_name, SUM(oi.quantity) AS qty, SUM(oi.line_total) AS sales
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.restaurant_id = ? AND o.status != 'rejected'
      GROUP BY oi.item_name ORDER BY qty DESC, sales DESC LIMIT 8
    `).all(rest.id).map((x) => ({ itemName: x.item_name, qty: x.qty, sales: round2(x.sales) }));

    const empResolvedRows = db.prepare(`
      SELECT assigned_employee_id, COUNT(*) AS cnt
      FROM waiter_requests WHERE restaurant_id = ? AND status = 'resolved' AND assigned_employee_id IS NOT NULL
      GROUP BY assigned_employee_id
    `).all(rest.id);
    const empResolvedMap = new Map(empResolvedRows.map((x) => [x.assigned_employee_id, x.cnt]));

    const employees = db.prepare('SELECT id, name, username, role, on_duty, created_at FROM employees WHERE restaurant_id = ? ORDER BY role ASC, name ASC')
      .all(rest.id).map((e) => ({
        id: e.id, name: e.name, username: e.username || '', role: e.role,
        onDuty: Boolean(e.on_duty), createdAt: e.created_at,
        resolvedRequests: empResolvedMap.get(e.id) || 0,
      }));

    const feedbackList = db.prepare('SELECT * FROM feedback WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(rest.id).map((f) => ({ id: f.id, tableNumber: f.table_number, rating: f.rating, comment: f.comment, createdAt: f.created_at }));

    const origin = buildBaseOrigin(req);
    const menu = db.prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY category ASC, is_popular DESC, name ASC').all(rest.id).map(parseMenuRow);
    const tables = db.prepare('SELECT id, table_number, label, capacity, status FROM restaurant_tables WHERE restaurant_id = ? ORDER BY table_number ASC')
      .all(rest.id).map((t) => {
        const tok = signTableToken(rest.id, t.table_number);
        const unbilledSubtotal = round2(
          db.prepare(`SELECT COALESCE(SUM(subtotal), 0) AS s FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND status != 'rejected'`).get(rest.id, t.id).s
        );
        const tableActiveOrders = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND table_id = ? AND status IN ('pending_approval','accepted','preparing','ready')`).get(rest.id, t.id).c;
        return {
          id: t.id, tableNumber: t.table_number, label: t.label, capacity: t.capacity, status: t.status,
          unbilledSubtotal, activeOrdersCount: tableActiveOrders,
          signedUrl: `${origin}/r/${encodeURIComponent(rest.slug)}?table=${t.table_number}&t=${encodeURIComponent(tok)}`,
        };
      });

    const recentOrders = attachOrderItems(
      db,
      db.prepare('SELECT * FROM orders WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 60').all(rest.id)
    );
    const waiterRequests = db.prepare('SELECT * FROM waiter_requests WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 60')
      .all(rest.id).map((w) => ({
        id: w.id, tableNumber: w.table_number, requestType: w.request_type,
        message: w.message, status: w.status, assignedEmployeeName: w.assigned_employee_name,
        createdAt: w.created_at, updatedAt: w.updated_at,
      }));
    const recentBills = db.prepare('SELECT * FROM bills WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(rest.id).map((b) => formatBill(b, []));

    return sendJson(res, 200, {
      restaurant: formatRestaurant(rest),
      accessLinks: {
        staffLoginUrl: `${origin}/r/${encodeURIComponent(rest.slug)}/staff`,
        ownerLoginUrl: `${origin}/r/${encodeURIComponent(rest.slug)}/owner`,
        counterLoginUrl: `${origin}/r/${encodeURIComponent(rest.slug)}/counter`,
        kitchenLoginUrl: `${origin}/r/${encodeURIComponent(rest.slug)}/kitchen`,
        waiterLoginUrl: `${origin}/r/${encodeURIComponent(rest.slug)}/waiter`,
      },
      metrics: {
        totalRevenue: round2(revenueRow.revenue),
        paidBillsCount: revenueRow.paid_count,
        activeOrdersCount,
        pendingApprovalCount,
        acceptedCount,
        preparingCount,
        readyCount,
        completedOrdersCount,
        rejectedOrdersCount,
        totalOrdersCount,
        avgOrderValue: round2(avgOrderRow.avg_val),
        avgRating: round2(avgRatingRow.avg_rating),
        feedbackCount: avgRatingRow.cnt,
        activeWaiterRequestsCount,
        resolvedWaiterRequestsCount,
        openBillsCount,
      },
      paymentBreakdown,
      topItems,
      employees,
      feedbackList,
      menu,
      tables,
      recentOrders,
      waiterRequests,
      recentBills,
    });
  }

  const settingsMatch = path.match(/^\/api\/restaurants\/([^/]+)\/settings$/);
  if (method === 'PATCH' && settingsMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(settingsMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);
    const body = await readJsonBody(req);

    const name = body.name !== undefined ? sanitizeText(body.name, 80) : rest.name;
    if (name.length < 2) throw new HttpError(400, 'Restaurant name cannot be shorter than 2 characters');
    const tagline = body.tagline !== undefined ? sanitizeText(body.tagline, 120) : rest.tagline;
    const cuisine = body.cuisine !== undefined ? sanitizeText(body.cuisine, 60) : rest.cuisine;
    const currency = body.currency !== undefined ? (sanitizeText(body.currency, 5) || rest.currency) : rest.currency;
    const vatRate = body.vatRate !== undefined ? clampRate(body.vatRate, rest.vat_rate, 0, 30) : rest.vat_rate;
    const serviceChargeRate = body.serviceChargeRate !== undefined ? clampRate(body.serviceChargeRate, rest.service_charge_rate, 0, 25) : rest.service_charge_rate;
    const accentColor = body.accentColor && /^#[0-9a-fA-F]{6}$/.test(body.accentColor) ? body.accentColor : rest.accent_color;
    const address = body.address !== undefined ? sanitizeText(body.address, 180) : (rest.address || '');
    const phone = body.phone !== undefined ? sanitizeText(body.phone, 40) : (rest.phone || '');
    const heroImage = body.heroImage !== undefined ? (body.heroImage === '' ? '' : sanitizeImageUrl(body.heroImage, 'hero_dawat')) : (rest.hero_image || '');
    let banglaQrImage = rest.bangla_qr_image || '';
    if (body.banglaQrImage !== undefined) {
      const rawQr = String(body.banglaQrImage || '').trim();
      banglaQrImage = rawQr === '' ? '' : sanitizeImageUrl(rawQr, '');
      if (banglaQrImage.startsWith('/images/food/')) banglaQrImage = '';
    }

    let quickFiltersJson = rest.quick_filters_json || '["Vegetarian","Spicy"]';
    if (body.quickFilters !== undefined) {
      quickFiltersJson = JSON.stringify(sanitizeQuickFilters(body.quickFilters));
    }

    db.prepare(`
      UPDATE restaurants SET name = ?, tagline = ?, cuisine = ?, currency = ?, vat_rate = ?, service_charge_rate = ?, accent_color = ?, address = ?, phone = ?, hero_image = ?, bangla_qr_image = ?, quick_filters_json = ? WHERE id = ?
    `).run(name, tagline, cuisine, currency, vatRate, serviceChargeRate, accentColor, address, phone, heroImage, banglaQrImage, quickFiltersJson, rest.id);

    const updated = formatRestaurant(db.prepare('SELECT * FROM restaurants WHERE id = ?').get(rest.id));
    broadcast(rest.id, 'settings:updated', { restaurant: updated });
    return sendJson(res, 200, { restaurant: updated });
  }

  const serveImageMatch = path.match(/^\/api\/images\/([a-z0-9_-]+)$/i);
  if ((method === 'GET' || method === 'HEAD') && serveImageMatch) {
    const imgId = serveImageMatch[1];
    const row = db.prepare('SELECT mime_type, data FROM menu_images WHERE id = ?').get(imgId);
    if (!row) throw new HttpError(404, 'Image not found');
    const buf = Buffer.from(row.data);
    res.writeHead(200, {
      'Content-Type': row.mime_type,
      'Content-Length': buf.length,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(method === 'HEAD' ? undefined : buf);
  }

  const uploadImgMatch = path.match(/^\/api\/restaurants\/([^/]+)\/menu\/upload-image$/);
  if (method === 'POST' && uploadImgMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(uploadImgMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);
    const body = await readJsonBody(req, 7 * 1024 * 1024);
    const { mimeType, buffer } = parseDataUrlImage(body.dataUrl);
    const id = `img_${randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare('INSERT INTO menu_images (id, restaurant_id, mime_type, data, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, rest.id, mimeType, buffer, now);
    return sendJson(res, 201, { imageId: id, imageUrl: `/api/images/${id}`, mimeType, size: buffer.length });
  }

  const menuCreateMatch = path.match(/^\/api\/restaurants\/([^/]+)\/menu$/);
  if (method === 'POST' && menuCreateMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(menuCreateMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);
    const body = await readJsonBody(req);

    const name = sanitizeText(body.name, 80);
    const category = sanitizeText(body.category || 'Mains', 40) || 'Mains';
    const description = sanitizeText(body.description || '', 240);
    const price = Number(body.price);
    if (name.length < 2) throw new HttpError(400, 'Dish name must be at least 2 characters');
    if (!Number.isFinite(price) || price < 0 || price > 100000) throw new HttpError(400, 'Price must be a valid non-negative number');

    const prepTimeMins = Math.max(1, Math.min(180, Number.parseInt(body.prepTimeMins ?? 15, 10) || 15));
    const artKey = sanitizeText(body.artKey || 'plate', 24) || 'plate';
    const imageUrl = sanitizeImageUrl(body.imageUrl, artKey);
    const incomingTags = Array.isArray(body.tags) ? sanitizeTags(body.tags) : [];
    const lowerTags = new Set(incomingTags.map((x) => x.toLowerCase()));
    const isVeg = body.isVeg || lowerTags.has('vegetarian') || lowerTags.has('veg') ? 1 : 0;
    const isSpicy = body.isSpicy || lowerTags.has('spicy') ? 1 : 0;
    if (isVeg && !lowerTags.has('vegetarian') && !lowerTags.has('veg')) incomingTags.unshift('Vegetarian');
    if (isSpicy && !lowerTags.has('spicy')) incomingTags.push('Spicy');
    const isPopular = body.isPopular ? 1 : 0;
    const available = body.available === false ? 0 : 1;
    const customizations = sanitizeCustomizations(body.customizations, price, category);

    const id = `menu_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO menu_items (id, restaurant_id, name, category, description, price, prep_time_mins, art_key, image_url, is_veg, is_spicy, is_popular, available, tags_json, customizations_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, rest.id, name, category, description, round2(price), prepTimeMins, artKey, imageUrl, isVeg, isSpicy, isPopular, available, JSON.stringify(incomingTags), JSON.stringify(customizations), now);

    const created = parseMenuRow(db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id));
    broadcast(rest.id, 'menu:updated', { action: 'created', item: created });
    return sendJson(res, 201, { item: created });
  }

  const menuItemMatch = path.match(/^\/api\/restaurants\/([^/]+)\/menu\/([^/]+)$/);
  if (method === 'PATCH' && menuItemMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(menuItemMatch[1]));
    const itemId = decodeURIComponent(menuItemMatch[2]);
    h.requireStaff(req, rest.id, ['owner']);
    const existing = db.prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?').get(itemId, rest.id);
    if (!existing) throw new HttpError(404, 'Menu item not found');

    const body = await readJsonBody(req);
    const name = body.name !== undefined ? sanitizeText(body.name, 80) : existing.name;
    if (name.length < 2) throw new HttpError(400, 'Dish name must be at least 2 characters');
    const category = body.category !== undefined ? sanitizeText(body.category, 40) : existing.category;
    const description = body.description !== undefined ? sanitizeText(body.description, 240) : existing.description;
    const price = body.price !== undefined ? round2(Number(body.price)) : existing.price;
    if (!Number.isFinite(price) || price < 0 || price > 100000) throw new HttpError(400, 'Invalid price');
    const prepTimeMins = body.prepTimeMins !== undefined ? Math.max(1, Math.min(180, Number.parseInt(body.prepTimeMins, 10) || 15)) : existing.prep_time_mins;
    const artKey = body.artKey !== undefined ? sanitizeText(body.artKey, 24) : existing.art_key;
    const imageUrl = body.imageUrl !== undefined ? sanitizeImageUrl(body.imageUrl, artKey) : (existing.image_url || `/images/food/${artKey}.jpg`);
    let tagsArr = [];
    if (body.tags !== undefined) {
      tagsArr = sanitizeTags(body.tags);
    } else {
      try { tagsArr = sanitizeTags(JSON.parse(existing.tags_json || '[]')); } catch { tagsArr = []; }
    }
    const lowerTags = new Set(tagsArr.map((x) => x.toLowerCase()));
    const isVeg = body.isVeg !== undefined ? (body.isVeg ? 1 : 0) : (body.tags !== undefined ? (lowerTags.has('vegetarian') || lowerTags.has('veg') ? 1 : 0) : existing.is_veg);
    const isSpicy = body.isSpicy !== undefined ? (body.isSpicy ? 1 : 0) : (body.tags !== undefined ? (lowerTags.has('spicy') ? 1 : 0) : existing.is_spicy);
    const isPopular = body.isPopular !== undefined ? (body.isPopular ? 1 : 0) : existing.is_popular;
    const available = body.available !== undefined ? (body.available ? 1 : 0) : existing.available;
    const customizationsJson = body.customizations !== undefined ? JSON.stringify(sanitizeCustomizations(body.customizations, price, category)) : existing.customizations_json;

    db.prepare(`
      UPDATE menu_items
      SET name = ?, category = ?, description = ?, price = ?, prep_time_mins = ?, art_key = ?, image_url = ?,
          is_veg = ?, is_spicy = ?, is_popular = ?, available = ?, tags_json = ?, customizations_json = ?
      WHERE id = ? AND restaurant_id = ?
    `).run(name, category, description, price, prepTimeMins, artKey, imageUrl, isVeg, isSpicy, isPopular, available, JSON.stringify(tagsArr), customizationsJson, itemId, rest.id);

    const updated = parseMenuRow(db.prepare('SELECT * FROM menu_items WHERE id = ?').get(itemId));
    broadcast(rest.id, 'menu:updated', { action: 'updated', item: updated });
    return sendJson(res, 200, { item: updated });
  }

  if (method === 'DELETE' && menuItemMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(menuItemMatch[1]));
    const itemId = decodeURIComponent(menuItemMatch[2]);
    h.requireStaff(req, rest.id, ['owner']);
    const resDel = db.prepare('DELETE FROM menu_items WHERE id = ? AND restaurant_id = ?').run(itemId, rest.id);
    if (resDel.changes === 0) throw new HttpError(404, 'Menu item not found');
    broadcast(rest.id, 'menu:updated', { action: 'deleted', itemId });
    return sendJson(res, 200, { ok: true });
  }

  const tablesMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables$/);
  if (method === 'POST' && tablesMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(tablesMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);
    const body = await readJsonBody(req);

    let tableNumber = body.tableNumber ? Number.parseInt(body.tableNumber, 10) : null;
    if (!tableNumber) {
      tableNumber = db.prepare('SELECT COALESCE(MAX(table_number), 0) AS m FROM restaurant_tables WHERE restaurant_id = ?').get(rest.id).m + 1;
    }
    if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 999) {
      throw new HttpError(400, 'Table number must be between 1 and 999');
    }
    if (db.prepare('SELECT id FROM restaurant_tables WHERE restaurant_id = ? AND table_number = ?').get(rest.id, tableNumber)) {
      throw new HttpError(409, `Table ${tableNumber} already exists`);
    }

    const label = sanitizeText(body.label || `Table ${tableNumber}`, 40) || `Table ${tableNumber}`;
    const capacity = Math.max(1, Math.min(30, Number.parseInt(body.capacity ?? 4, 10) || 4));
    const id = `tbl_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO restaurant_tables (id, restaurant_id, table_number, label, capacity, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'available', ?)
    `).run(id, rest.id, tableNumber, label, capacity, now);

    const origin = buildBaseOrigin(req);
    const tok = signTableToken(rest.id, tableNumber);
    const created = {
      id, tableNumber, label, capacity, status: 'available',
      signedUrl: `${origin}/r/${encodeURIComponent(rest.slug)}?table=${tableNumber}&t=${encodeURIComponent(tok)}`,
    };
    broadcast(rest.id, 'tables:updated', { action: 'created', table: created });
    return sendJson(res, 201, { table: created });
  }

  const tableDeleteMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/([^/]+)$/);
  if (method === 'DELETE' && tableDeleteMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(tableDeleteMatch[1]));
    const tableId = decodeURIComponent(tableDeleteMatch[2]);
    h.requireStaff(req, rest.id, ['owner']);

    const tbl = db.prepare('SELECT * FROM restaurant_tables WHERE id = ? AND restaurant_id = ?').get(tableId, rest.id);
    if (!tbl) throw new HttpError(404, 'Table not found');
    const activeOrders = db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE table_id = ? AND status IN ('pending_approval','accepted','preparing','ready')`).get(tbl.id).c;
    if (activeOrders > 0) throw new HttpError(409, 'Cannot delete a table with active kitchen or counter orders');
    db.prepare('DELETE FROM restaurant_tables WHERE id = ? AND restaurant_id = ?').run(tableId, rest.id);
    broadcast(rest.id, 'tables:updated', { action: 'deleted', tableId });
    return sendJson(res, 200, { ok: true });
  }

  const empCreateMatch = path.match(/^\/api\/restaurants\/([^/]+)\/employees$/);
  if (method === 'POST' && empCreateMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(empCreateMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);
    const body = await readJsonBody(req);
    const name = sanitizeText(body.name, 60);
    const role = sanitizeText(body.role, 20);
    const pin = String(body.password ?? body.pin ?? '').trim();
    if (name.length < 2) throw new HttpError(400, 'Employee name must be at least 2 characters');
    if (!['owner', 'counter', 'kitchen', 'waiter'].includes(role)) throw new HttpError(400, 'Invalid role');
    if (!isValidCredential(pin)) throw new HttpError(400, 'PIN/Password must be 4 to 64 characters');

    let username = body.username ? normalizeUsername(body.username) : `${rest.slug}.${role}.${randomUUID().slice(0, 4)}`;
    if (!isValidUsername(username)) {
      throw new HttpError(400, 'Username must be 3-64 characters using letters, numbers, dots, underscores, @, or hyphens.');
    }
    if (db.prepare('SELECT id FROM employees WHERE LOWER(username) = ?').get(username)) {
      throw new HttpError(409, `Username '${username}' is already taken.`);
    }

    const id = `emp_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO employees (id, restaurant_id, name, username, role, pin, pin_hash, on_duty, created_at) VALUES (?, ?, ?, ?, ?, '', ?, 1, ?)`)
      .run(id, rest.id, name, username, role, hashPin(pin), now);
    return sendJson(res, 201, { employee: { id, name, username, role, onDuty: true, createdAt: now } });
  }

  const empItemMatch = path.match(/^\/api\/restaurants\/([^/]+)\/employees\/([^/]+)$/);
  if (method === 'PATCH' && empItemMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(empItemMatch[1]));
    const empId = decodeURIComponent(empItemMatch[2]);
    h.requireStaff(req, rest.id, ['owner']);
    const emp = db.prepare('SELECT * FROM employees WHERE id = ? AND restaurant_id = ?').get(empId, rest.id);
    if (!emp) throw new HttpError(404, 'Employee not found');

    const body = await readJsonBody(req);
    const name = body.name !== undefined ? sanitizeText(body.name, 60) : emp.name;
    const onDuty = body.onDuty !== undefined ? (body.onDuty ? 1 : 0) : emp.on_duty;
    let username = emp.username || '';
    if (body.username !== undefined && String(body.username).trim() !== '') {
      const nextU = normalizeUsername(body.username);
      if (!isValidUsername(nextU)) {
        throw new HttpError(400, 'Username must be 3-64 characters using letters, numbers, dots, underscores, @, or hyphens.');
      }
      const conflict = db.prepare('SELECT id FROM employees WHERE LOWER(username) = ? AND id != ?').get(nextU, empId);
      if (conflict) throw new HttpError(409, `Username '${nextU}' is already taken.`);
      username = nextU;
    }
    let nextPinHash = emp.pin_hash;
    const rawSecret = body.password !== undefined ? body.password : body.pin;
    if (rawSecret !== undefined && String(rawSecret).trim() !== '') {
      const pin = String(rawSecret).trim();
      if (!isValidCredential(pin)) throw new HttpError(400, 'PIN/Password must be 4 to 64 characters');
      nextPinHash = hashPin(pin);
    }

    if (emp.role === 'owner' && onDuty === 0) {
      const activeOwners = db.prepare(`SELECT COUNT(*) AS c FROM employees WHERE restaurant_id = ? AND role = 'owner' AND on_duty = 1`).get(rest.id).c;
      if (activeOwners <= 1) throw new HttpError(409, 'Cannot deactivate the last active owner');
    }
    db.prepare('UPDATE employees SET name = ?, username = ?, on_duty = ?, pin = \'\', pin_hash = ? WHERE id = ? AND restaurant_id = ?').run(name, username, onDuty, nextPinHash, empId, rest.id);
    return sendJson(res, 200, { employee: { id: empId, name, username, role: emp.role, onDuty: Boolean(onDuty) } });
  }

  if (method === 'DELETE' && empItemMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(empItemMatch[1]));
    const empId = decodeURIComponent(empItemMatch[2]);
    h.requireStaff(req, rest.id, ['owner']);
    const emp = db.prepare('SELECT * FROM employees WHERE id = ? AND restaurant_id = ?').get(empId, rest.id);
    if (!emp) throw new HttpError(404, 'Employee not found');
    if (emp.role === 'owner') {
      const ownersCount = db.prepare(`SELECT COUNT(*) AS c FROM employees WHERE restaurant_id = ? AND role = 'owner'`).get(rest.id).c;
      if (ownersCount <= 1) throw new HttpError(409, 'Cannot remove the last owner account');
    }
    db.prepare('DELETE FROM employees WHERE id = ? AND restaurant_id = ?').run(empId, rest.id);
    return sendJson(res, 200, { ok: true });
  }

  const exportMatch = path.match(/^\/api\/restaurants\/([^/]+)\/owner\/export\.csv$/);
  if (method === 'GET' && exportMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(exportMatch[1]));
    h.requireStaff(req, rest.id, ['owner']);
    const bills = db.prepare(`SELECT receipt_number, table_number, subtotal, vat_amount, service_charge_amount, discount_amount, total_amount, payment_method, paid_at FROM bills WHERE restaurant_id = ? AND status = 'paid' ORDER BY paid_at DESC`).all(rest.id);
    const csvSafe = (v) => {
      const s = String(v ?? '');
      const needsPrefix = /^[=+\-@\t\r]/.test(s);
      return `"${(needsPrefix ? `'${s}` : s).replace(/"/g, '""')}"`;
    };
    const csvLines = [
      'Receipt,Table,Subtotal,VAT,ServiceCharge,Discount,Total,PaymentMethod,PaidAt',
      ...bills.map((b) => [b.receipt_number, b.table_number, b.subtotal, b.vat_amount, b.service_charge_amount, b.discount_amount, b.total_amount, b.payment_method, b.paid_at].map(csvSafe).join(',')),
    ];
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${rest.slug}-sales.csv"`,
    });
    return res.end(csvLines.join('\n'));
  }

  return false;
}
