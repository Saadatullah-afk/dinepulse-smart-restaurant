import { randomUUID } from 'node:crypto';
import {
  HttpError, VALID_WAITER_TYPES, VALID_PAYMENT_METHODS, VALID_GAME_TYPES,
  round2, sanitizeText, readJsonBody, sendJson, parseMenuRow, attachOrderItems, formatBill,
} from './helpers.js';

export async function handleCustomerRoutes(req, res, url, ctx) {
  const { db, h, broadcast } = ctx;
  const path = url.pathname;
  const method = req.method;

  const tableStateMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/state$/);
  if (method === 'GET' && tableStateMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(tableStateMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, tableStateMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    return sendJson(res, 200, h.getTableState(rest, tbl, url.searchParams.get('receiptId')));
  }

  // Start New Dining Session: hides past declined/completed orders & resolved requests from customer view while keeping full DB history for Counter & Owner
  const sessionResetMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/session\/reset$/);
  if (method === 'POST' && sessionResetMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(sessionResetMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, sessionResetMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const now = new Date().toISOString();
    db.prepare('UPDATE restaurant_tables SET session_reset_at = ? WHERE id = ? AND restaurant_id = ?')
      .run(now, tbl.id, rest.id);
    const updatedTbl = db.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(tbl.id);
    return sendJson(res, 200, { ok: true, sessionResetAt: now, tableState: h.getTableState(rest, updatedTbl, null) });
  }

  // Shared Table Cart: GET current cart for all devices at this table
  const getCartMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/cart$/);
  if (method === 'GET' && getCartMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(getCartMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, getCartMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    return sendJson(res, 200, { cart: h.getTableCart(rest.id, tbl.id) });
  }

  // Shared Table Cart: DELETE entire cart
  if (method === 'DELETE' && getCartMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(getCartMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, getCartMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    db.prepare('DELETE FROM table_cart_items WHERE restaurant_id = ? AND table_id = ?').run(rest.id, tbl.id);
    const cart = h.getTableCart(rest.id, tbl.id);
    broadcast(rest.id, 'cart:updated', { tableNumber: tbl.table_number, cart, action: 'cleared' });
    return sendJson(res, 200, { cart });
  }

  // Shared Table Cart: POST add item from any guest's device at this table
  const cartAddMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/cart\/items$/);
  if (method === 'POST' && cartAddMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(cartAddMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, cartAddMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const body = await readJsonBody(req);

    const menuItemId = sanitizeText(body.menuItemId, 64);
    const qty = Number(body.quantity ?? 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new HttpError(400, 'Item quantity must be an integer between 1 and 50');
    }
    const menuRow = db.prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?').get(menuItemId, rest.id);
    if (!menuRow) throw new HttpError(404, 'Menu item not found in this restaurant');
    if (!menuRow.available) throw new HttpError(409, `'${menuRow.name}' is currently out of stock`);

    const parsedMenu = parseMenuRow(menuRow);
    const sizes = parsedMenu.customizations.sizes;
    const spices = parsedMenu.customizations.spices;
    const addonsCatalog = parsedMenu.customizations.addons;

    let selectedSize = sanitizeText(body.selectedSize || '', 40);
    let sizeDelta = 0;
    if (sizes.length > 0) {
      const foundSize = sizes.find((s) => s.name === selectedSize) || sizes[0];
      selectedSize = foundSize.name;
      sizeDelta = Number(foundSize.delta || 0);
    } else {
      selectedSize = 'Regular';
    }

    let selectedSpice = sanitizeText(body.selectedSpice || '', 40);
    if (spices.length > 0) {
      if (!spices.includes(selectedSpice)) selectedSpice = spices[0];
    } else {
      selectedSpice = 'Standard';
    }

    const reqAddonNames = Array.isArray(body.addons) ? body.addons : [];
    const selectedAddons = [];
    let addonTotal = 0;
    for (const aName of reqAddonNames) {
      const nameStr = typeof aName === 'string' ? aName : aName?.name;
      const foundAddon = addonsCatalog.find((a) => a.name === nameStr);
      if (foundAddon && !selectedAddons.some((x) => x.name === foundAddon.name)) {
        selectedAddons.push({ name: foundAddon.name, price: Number(foundAddon.price || 0) });
        addonTotal += Number(foundAddon.price || 0);
      }
    }
    selectedAddons.sort((a, b) => a.name.localeCompare(b.name));

    const unitPrice = round2(parsedMenu.price + sizeDelta);
    const addonsJson = JSON.stringify(selectedAddons);
    const notes = sanitizeText(body.notes || '', 150);
    const addedBy = sanitizeText(body.addedBy || 'Table Guest', 40) || 'Table Guest';
    const now = new Date().toISOString();

    const existing = db.prepare(`
      SELECT * FROM table_cart_items
      WHERE restaurant_id = ? AND table_id = ? AND menu_item_id = ?
        AND selected_size = ? AND selected_spice = ? AND addons_json = ?
        AND notes = ? AND added_by = ?
    `).get(rest.id, tbl.id, parsedMenu.id, selectedSize, selectedSpice, addonsJson, notes, addedBy);

    if (existing) {
      const nextQty = Math.min(50, existing.quantity + qty);
      db.prepare('UPDATE table_cart_items SET quantity = ?, unit_price = ?, addon_total = ?, updated_at = ? WHERE id = ?')
        .run(nextQty, unitPrice, round2(addonTotal), now, existing.id);
    } else {
      const id = `cart_${randomUUID().slice(0, 10)}`;
      db.prepare(`
        INSERT INTO table_cart_items (id, restaurant_id, table_id, menu_item_id, item_name, unit_price, selected_size, selected_spice, addons_json, addon_total, quantity, notes, added_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, rest.id, tbl.id, parsedMenu.id, parsedMenu.name, unitPrice,
        selectedSize, selectedSpice, addonsJson, round2(addonTotal), qty, notes, addedBy, now, now
      );
    }

    const cart = h.getTableCart(rest.id, tbl.id);
    broadcast(rest.id, 'cart:updated', {
      tableNumber: tbl.table_number,
      cart,
      action: 'added',
      itemName: parsedMenu.name,
      addedBy,
    });
    return sendJson(res, 201, { cart });
  }

  // Shared Table Cart: PATCH quantity or DELETE specific item
  const cartItemMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/cart\/items\/([^/]+)$/);
  if (method === 'PATCH' && cartItemMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(cartItemMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, cartItemMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const cartItemId = decodeURIComponent(cartItemMatch[3]);
    const body = await readJsonBody(req);
    const row = db.prepare('SELECT * FROM table_cart_items WHERE id = ? AND restaurant_id = ? AND table_id = ?')
      .get(cartItemId, rest.id, tbl.id);
    if (!row) throw new HttpError(404, 'Cart item not found');

    const qty = Number(body.quantity);
    if (!Number.isInteger(qty) || qty > 50) {
      throw new HttpError(400, 'Quantity must be an integer up to 50');
    }
    if (qty <= 0) {
      db.prepare('DELETE FROM table_cart_items WHERE id = ?').run(row.id);
    } else {
      db.prepare('UPDATE table_cart_items SET quantity = ?, updated_at = ? WHERE id = ?')
        .run(qty, new Date().toISOString(), row.id);
    }

    const cart = h.getTableCart(rest.id, tbl.id);
    broadcast(rest.id, 'cart:updated', { tableNumber: tbl.table_number, cart, action: qty <= 0 ? 'removed' : 'updated' });
    return sendJson(res, 200, { cart });
  }

  if (method === 'DELETE' && cartItemMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(cartItemMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, cartItemMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const cartItemId = decodeURIComponent(cartItemMatch[3]);
    db.prepare('DELETE FROM table_cart_items WHERE id = ? AND restaurant_id = ? AND table_id = ?')
      .run(cartItemId, rest.id, tbl.id);
    const cart = h.getTableCart(rest.id, tbl.id);
    broadcast(rest.id, 'cart:updated', { tableNumber: tbl.table_number, cart, action: 'removed' });
    return sendJson(res, 200, { cart });
  }

  const createOrderMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/orders$/);
  if (method === 'POST' && createOrderMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(createOrderMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, createOrderMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const body = await readJsonBody(req);

    const fromSharedCart = Boolean(body.fromSharedCart);
    let sourceItems = Array.isArray(body.items) ? body.items : [];
    if (fromSharedCart) {
      const cartRows = db.prepare('SELECT * FROM table_cart_items WHERE restaurant_id = ? AND table_id = ? ORDER BY created_at ASC')
        .all(rest.id, tbl.id);
      if (cartRows.length === 0) throw new HttpError(400, 'The shared table cart is empty.');
      sourceItems = cartRows.map((c) => {
        let parsedAddons = [];
        try { parsedAddons = JSON.parse(c.addons_json || '[]'); } catch { parsedAddons = []; }
        const noteParts = [];
        if (c.added_by) noteParts.push(`For ${c.added_by}`);
        if (c.notes) noteParts.push(c.notes);
        return {
          menuItemId: c.menu_item_id,
          quantity: c.quantity,
          selectedSize: c.selected_size,
          selectedSpice: c.selected_spice,
          addons: parsedAddons.map((a) => (typeof a === 'string' ? a : a.name)),
          notes: noteParts.join(' - '),
        };
      });
    }

    if (!Array.isArray(sourceItems) || sourceItems.length === 0) {
      throw new HttpError(400, 'Order must contain at least one item');
    }
    if (sourceItems.length > 50) throw new HttpError(400, 'Too many distinct line items in one order');

    const customerName = sanitizeText(body.customerName || `Table ${tbl.table_number} Group`, 60) || `Table ${tbl.table_number} Group`;
    const orderNotes = sanitizeText(body.notes || '', 250);
    const getItemStmt = db.prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?');

    const computedLines = [];
    let orderSubtotal = 0;

    for (const reqItem of sourceItems) {
      const menuItemId = sanitizeText(reqItem.menuItemId, 64);
      const qty = Number(reqItem.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
        throw new HttpError(400, 'Item quantity must be an integer between 1 and 50');
      }
      const menuRow = getItemStmt.get(menuItemId, rest.id);
      if (!menuRow) throw new HttpError(404, `Menu item '${menuItemId}' does not exist in this restaurant`);
      if (!menuRow.available) throw new HttpError(409, `'${menuRow.name}' is currently out of stock`);

      const parsedMenu = parseMenuRow(menuRow);
      const sizes = parsedMenu.customizations.sizes;
      const spices = parsedMenu.customizations.spices;
      const addonsCatalog = parsedMenu.customizations.addons;

      let selectedSize = sanitizeText(reqItem.selectedSize || '', 40);
      let sizeDelta = 0;
      if (sizes.length > 0) {
        const foundSize = sizes.find((s) => s.name === selectedSize) || sizes[0];
        selectedSize = foundSize.name;
        sizeDelta = Number(foundSize.delta || 0);
      } else {
        selectedSize = 'Regular';
      }

      let selectedSpice = sanitizeText(reqItem.selectedSpice || '', 40);
      if (spices.length > 0) {
        if (!spices.includes(selectedSpice)) selectedSpice = spices[0];
      } else {
        selectedSpice = 'Standard';
      }

      const reqAddonNames = Array.isArray(reqItem.addons) ? reqItem.addons : [];
      const selectedAddons = [];
      let addonTotal = 0;
      for (const aName of reqAddonNames) {
        const nameStr = typeof aName === 'string' ? aName : aName?.name;
        const foundAddon = addonsCatalog.find((a) => a.name === nameStr);
        if (foundAddon && !selectedAddons.some((x) => x.name === foundAddon.name)) {
          selectedAddons.push({ name: foundAddon.name, price: Number(foundAddon.price || 0) });
          addonTotal += Number(foundAddon.price || 0);
        }
      }

      const unitPrice = round2(parsedMenu.price + sizeDelta);
      const lineTotal = round2((unitPrice + addonTotal) * qty);
      orderSubtotal = round2(orderSubtotal + lineTotal);

      computedLines.push({
        id: randomUUID(), menuItemId: parsedMenu.id, itemName: parsedMenu.name,
        unitPrice, quantity: qty, selectedSize, selectedSpice,
        addonsJson: JSON.stringify(selectedAddons), addonTotal: round2(addonTotal),
        lineTotal, notes: sanitizeText(reqItem.notes || '', 150),
      });
    }

    const orderId = `ord_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO orders (id, restaurant_id, table_id, table_number, customer_name, status, rejection_reason, subtotal, notes, billed_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'pending_approval', '', ?, ?, NULL, ?, ?)
      `).run(orderId, rest.id, tbl.id, tbl.table_number, customerName, orderSubtotal, orderNotes, now, now);

      const insLine = db.prepare(`
        INSERT INTO order_items (id, order_id, menu_item_id, item_name, unit_price, quantity, selected_size, selected_spice, addons_json, addon_total, line_total, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const l of computedLines) {
        insLine.run(
          l.id, orderId, l.menuItemId, l.itemName, l.unitPrice, l.quantity,
          l.selectedSize, l.selectedSpice, l.addonsJson, l.addonTotal, l.lineTotal, l.notes
        );
      }
      if (fromSharedCart) {
        db.prepare('DELETE FROM table_cart_items WHERE restaurant_id = ? AND table_id = ?').run(rest.id, tbl.id);
      }
      h.syncTableOccupancy(rest.id, tbl.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const createdOrder = attachOrderItems(db, [db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)])[0];
    broadcast(rest.id, 'order:created', { order: createdOrder });
    if (fromSharedCart) {
      broadcast(rest.id, 'cart:updated', { tableNumber: tbl.table_number, cart: h.getTableCart(rest.id, tbl.id), action: 'submitted' });
    }
    return sendJson(res, 201, { order: createdOrder });
  }

  const waiterReqMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/waiter-requests$/);
  if (method === 'POST' && waiterReqMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(waiterReqMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, waiterReqMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const body = await readJsonBody(req);
    const requestType = sanitizeText(body.requestType, 30);
    if (!VALID_WAITER_TYPES.has(requestType)) throw new HttpError(400, 'Invalid waiter request type');

    const message = sanitizeText(body.message || '', 240);
    const id = `wreq_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO waiter_requests (id, restaurant_id, table_id, table_number, request_type, message, status, assigned_employee_id, assigned_employee_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, '', ?, ?)
    `).run(id, rest.id, tbl.id, tbl.table_number, requestType, message, now, now);

    const created = db.prepare('SELECT * FROM waiter_requests WHERE id = ?').get(id);
    const formatted = {
      id: created.id, restaurantId: created.restaurant_id, tableId: created.table_id,
      tableNumber: created.table_number, requestType: created.request_type,
      message: created.message, status: created.status,
      assignedEmployeeName: created.assigned_employee_name,
      createdAt: created.created_at, updatedAt: created.updated_at,
    };
    broadcast(rest.id, 'waiter:created', { request: formatted });
    return sendJson(res, 201, { request: formatted });
  }

  const billReqMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/bill-request$/);
  if (method === 'POST' && billReqMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(billReqMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, billReqMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);

    const existingBill = db
      .prepare(`SELECT * FROM bills WHERE restaurant_id = ? AND table_id = ? AND status IN ('requested', 'sent') ORDER BY created_at DESC LIMIT 1`)
      .get(rest.id, tbl.id);
    if (existingBill) {
      const linkedOrders = attachOrderItems(db, db.prepare('SELECT * FROM orders WHERE billed_id = ? ORDER BY created_at ASC').all(existingBill.id));
      return sendJson(res, 200, { bill: formatBill(existingBill, linkedOrders), alreadyExists: true });
    }

    const unbilledOrders = db
      .prepare(`SELECT * FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND status != 'rejected' ORDER BY created_at ASC`)
      .all(rest.id, tbl.id);
    if (unbilledOrders.length === 0) throw new HttpError(400, 'No active orders found for this table to bill');

    const totals = h.computeBillTotals(rest, unbilledOrders, 0);
    const billId = `bill_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO bills (id, restaurant_id, table_id, table_number, status, subtotal, vat_rate, vat_amount, service_charge_rate, service_charge_amount, discount_amount, total_amount, created_at)
        VALUES (?, ?, ?, ?, 'requested', ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        billId, rest.id, tbl.id, tbl.table_number, totals.subtotal, totals.vatRate, totals.vatAmount,
        totals.serviceChargeRate, totals.serviceChargeAmount, totals.totalAmount, now
      );
      h.syncTableOccupancy(rest.id, tbl.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const createdBill = db.prepare('SELECT * FROM bills WHERE id = ?').get(billId);
    const formatted = formatBill(createdBill, attachOrderItems(db, unbilledOrders));
    broadcast(rest.id, 'bill:requested', { bill: formatted });
    return sendJson(res, 201, { bill: formatted });
  }

  const payBillMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/bills\/([^/]+)\/pay$/);
  if (method === 'POST' && payBillMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(payBillMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, payBillMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const billId = decodeURIComponent(payBillMatch[3]);
    const body = await readJsonBody(req);
    const paymentMethod = sanitizeText(body.paymentMethod, 20);
    if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
      throw new HttpError(400, 'Invalid payment method. Choose bkash, nagad, card, or cash');
    }

    const bill = db.prepare('SELECT * FROM bills WHERE id = ? AND restaurant_id = ? AND table_id = ?').get(billId, rest.id, tbl.id);
    if (!bill) throw new HttpError(404, 'Bill not found for this table');
    if (bill.status === 'paid') throw new HttpError(409, 'This bill has already been paid');
    if (bill.status !== 'sent') throw new HttpError(409, 'Counter must prepare and send the digital bill before checkout');

    const now = new Date().toISOString();
    const receiptNumber = `RCP-${tbl.table_number}-${randomUUID().slice(0, 6).toUpperCase()}`;
    let cashWaiterReq = null;
    db.exec('BEGIN');
    try {
      db.prepare(`UPDATE bills SET status = 'paid', payment_method = ?, receipt_number = ?, paid_at = ? WHERE id = ?`)
        .run(paymentMethod, receiptNumber, now, bill.id);
      db.prepare(`UPDATE restaurant_tables SET session_reset_at = ? WHERE id = ?`).run(now, tbl.id);
      if (paymentMethod === 'cash') {
        const wId = `wreq_${randomUUID().slice(0, 8)}`;
        const wMsg = `Collect cash payment (${rest.currency}${bill.total_amount}) from Table ${tbl.table_number} (Receipt #${receiptNumber})`;
        db.prepare(`
          INSERT INTO waiter_requests (id, restaurant_id, table_id, table_number, request_type, message, status, assigned_employee_id, assigned_employee_name, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'payment_help', ?, 'pending', NULL, '', ?, ?)
        `).run(wId, rest.id, tbl.id, tbl.table_number, wMsg, now, now);
        cashWaiterReq = {
          id: wId, restaurantId: rest.id, tableId: tbl.id,
          tableNumber: tbl.table_number, requestType: 'payment_help',
          message: wMsg, status: 'pending', assignedEmployeeName: '',
          createdAt: now, updatedAt: now,
        };
      }
      h.syncTableOccupancy(rest.id, tbl.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const paidBill = db.prepare('SELECT * FROM bills WHERE id = ?').get(bill.id);
    const linkedOrders = attachOrderItems(db, db.prepare('SELECT * FROM orders WHERE billed_id = ? ORDER BY created_at ASC').all(bill.id));
    const formatted = formatBill(paidBill, linkedOrders);
    broadcast(rest.id, 'bill:paid', { bill: formatted });
    if (cashWaiterReq) {
      broadcast(rest.id, 'waiter:created', { request: cashWaiterReq });
    }
    return sendJson(res, 200, { receipt: formatted, waiterNotified: Boolean(cashWaiterReq), waiterRequest: cashWaiterReq });
  }

  const gameScoreMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/games\/score$/);
  if (method === 'POST' && gameScoreMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(gameScoreMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, gameScoreMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const body = await readJsonBody(req);
    const gameType = sanitizeText(body.gameType, 20);
    if (!VALID_GAME_TYPES.has(gameType)) throw new HttpError(400, 'Invalid game type');
    const score = Number.parseInt(body.score, 10);
    if (!Number.isFinite(score) || score < 0 || score > 100000) {
      throw new HttpError(400, 'Score must be between 0 and 100000');
    }
    const playerName = sanitizeText(body.playerName || `Table ${tbl.table_number}`, 40) || `Table ${tbl.table_number}`;
    const details = sanitizeText(body.details || '', 80);
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO game_scores (id, restaurant_id, table_id, table_number, player_name, game_type, score, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), rest.id, tbl.id, tbl.table_number, playerName, gameType, score, details, now);

    const leaderboard = h.getLeaderboard(rest.id);
    broadcast(rest.id, 'leaderboard:updated', leaderboard);
    return sendJson(res, 201, { ok: true, leaderboard });
  }

  const leaderboardMatch = path.match(/^\/api\/restaurants\/([^/]+)\/leaderboard$/);
  if (method === 'GET' && leaderboardMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(leaderboardMatch[1]));
    return sendJson(res, 200, h.getLeaderboard(rest.id));
  }

  const feedbackMatch = path.match(/^\/api\/restaurants\/([^/]+)\/tables\/(\d+)\/feedback$/);
  if (method === 'POST' && feedbackMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(feedbackMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, feedbackMatch[2]);
    h.assertTableTokenIfPresent(req, url, rest.id, tbl.table_number);
    const body = await readJsonBody(req);
    const rating = Number.parseInt(body.rating, 10);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new HttpError(400, 'Rating must be an integer between 1 and 5');
    }
    const comment = sanitizeText(body.comment || '', 300);
    let billId = null;
    if (body.billId) {
      const billRow = db.prepare('SELECT id FROM bills WHERE id = ? AND restaurant_id = ? AND table_id = ?')
        .get(String(body.billId), rest.id, tbl.id);
      if (!billRow) throw new HttpError(400, 'Referenced bill does not belong to this table');
      billId = billRow.id;
    }
    const id = `fb_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO feedback (id, restaurant_id, table_id, table_number, bill_id, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, rest.id, tbl.id, tbl.table_number, billId, rating, comment, now);

    broadcast(rest.id, 'feedback:created', { id, tableNumber: tbl.table_number, rating, comment, createdAt: now });
    return sendJson(res, 201, { ok: true, feedback: { id, rating, comment, createdAt: now } });
  }

  return false;
}
