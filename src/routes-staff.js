import { randomUUID } from 'node:crypto';
import {
  HttpError, VALID_PAYMENT_METHODS, round2, sanitizeText,
  readJsonBody, sendJson, attachOrderItems, formatBill, formatRestaurant,
} from './helpers.js';

export async function handleStaffRoutes(req, res, url, ctx) {
  const { db, h, broadcast } = ctx;
  const path = url.pathname;
  const method = req.method;

  const staffDashMatch = path.match(/^\/api\/restaurants\/([^/]+)\/staff\/dashboard$/);
  if (method === 'GET' && staffDashMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(staffDashMatch[1]));
    h.requireStaff(req, rest.id, ['owner', 'counter', 'kitchen', 'waiter']);

    const tables = db
      .prepare('SELECT id, table_number, label, capacity, status FROM restaurant_tables WHERE restaurant_id = ? ORDER BY table_number ASC')
      .all(rest.id)
      .map((t) => ({
        id: t.id, tableNumber: t.table_number, label: t.label, capacity: t.capacity, status: t.status,
        unbilledSubtotal: round2(
          db.prepare(`SELECT COALESCE(SUM(subtotal), 0) AS s FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND status != 'rejected'`).get(rest.id, t.id).s
        ),
      }));

    const orders = attachOrderItems(
      db,
      db.prepare('SELECT * FROM orders WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 100').all(rest.id)
    );

    const waiterRequests = db
      .prepare('SELECT * FROM waiter_requests WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 60')
      .all(rest.id)
      .map((w) => ({
        id: w.id, restaurantId: w.restaurant_id, tableId: w.table_id,
        tableNumber: w.table_number, requestType: w.request_type, message: w.message,
        status: w.status, assignedEmployeeName: w.assigned_employee_name,
        createdAt: w.created_at, updatedAt: w.updated_at,
      }));

    const bills = db
      .prepare('SELECT * FROM bills WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(rest.id)
      .map((b) => {
        const bOrders = attachOrderItems(
          db,
          b.status === 'requested'
            ? db.prepare(`SELECT * FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND status != 'rejected' ORDER BY created_at ASC`).all(rest.id, b.table_id)
            : db.prepare('SELECT * FROM orders WHERE billed_id = ? ORDER BY created_at ASC').all(b.id)
        );
        return formatBill(b, bOrders);
      });

    return sendJson(res, 200, { restaurant: formatRestaurant(rest), tables, orders, waiterRequests, bills });
  }

  const orderStatusMatch = path.match(/^\/api\/restaurants\/([^/]+)\/orders\/([^/]+)\/status$/);
  if (method === 'PATCH' && orderStatusMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(orderStatusMatch[1]));
    const orderId = decodeURIComponent(orderStatusMatch[2]);
    const session = h.requireStaff(req, rest.id, ['owner', 'counter', 'kitchen']);
    const body = await readJsonBody(req);
    const nextStatus = sanitizeText(body.status, 30);
    const rejectionReason = sanitizeText(body.reason || '', 200);

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(orderId, rest.id);
    if (!order) throw new HttpError(404, 'Order not found in this restaurant');

    const allowedTransitions = {
      pending_approval: { accepted: ['owner', 'counter'], rejected: ['owner', 'counter'] },
      accepted: { preparing: ['owner', 'kitchen'], rejected: ['owner', 'counter'] },
      preparing: { ready: ['owner', 'kitchen'] },
      ready: { completed: ['owner', 'kitchen', 'counter'] },
    };

    const roleSet = allowedTransitions[order.status]?.[nextStatus];
    if (!roleSet) throw new HttpError(409, `Cannot transition order from '${order.status}' to '${nextStatus}'`);
    if (!roleSet.includes(session.role)) {
      throw new HttpError(403, `Role '${session.role}' cannot move order to '${nextStatus}'`);
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE orders SET status = ?, rejection_reason = ?, handled_by_name = ?, handled_by_role = ?, handled_at = ?, updated_at = ? WHERE id = ?')
        .run(nextStatus, nextStatus === 'rejected' ? (rejectionReason || 'Declined by counter') : order.rejection_reason, session.name, session.role, now, now, order.id);
      h.syncTableOccupancy(rest.id, order.table_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = attachOrderItems(db, [db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)])[0];
    broadcast(rest.id, 'order:updated', { order: updated });
    return sendJson(res, 200, { order: updated });
  }

  const waiterPatchMatch = path.match(/^\/api\/restaurants\/([^/]+)\/waiter-requests\/([^/]+)$/);
  if (method === 'PATCH' && waiterPatchMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(waiterPatchMatch[1]));
    const reqId = decodeURIComponent(waiterPatchMatch[2]);
    const session = h.requireStaff(req, rest.id, ['owner', 'waiter', 'counter']);
    const body = await readJsonBody(req);
    const nextStatus = sanitizeText(body.status, 20);

    const wReq = db.prepare('SELECT * FROM waiter_requests WHERE id = ? AND restaurant_id = ?').get(reqId, rest.id);
    if (!wReq) throw new HttpError(404, 'Waiter request not found');
    if (wReq.status === 'resolved') throw new HttpError(409, 'Request is already resolved');
    if (!['accepted', 'resolved'].includes(nextStatus)) throw new HttpError(400, 'Status must be accepted or resolved');
    if (wReq.status === 'accepted' && nextStatus === 'accepted') {
      throw new HttpError(409, 'Request is already accepted by a waiter');
    }

    const now = new Date().toISOString();
    const assignedId = wReq.assigned_employee_id || session.employee_id;
    const assignedName = wReq.assigned_employee_name || session.name;
    db.prepare(`
      UPDATE waiter_requests
      SET status = ?, assigned_employee_id = ?, assigned_employee_name = ?, updated_at = ?
      WHERE id = ?
    `).run(nextStatus, assignedId, assignedName, now, wReq.id);

    const updated = db.prepare('SELECT * FROM waiter_requests WHERE id = ?').get(wReq.id);
    const formatted = {
      id: updated.id, restaurantId: updated.restaurant_id, tableId: updated.table_id,
      tableNumber: updated.table_number, requestType: updated.request_type,
      message: updated.message, status: updated.status,
      assignedEmployeeName: updated.assigned_employee_name,
      createdAt: updated.created_at, updatedAt: updated.updated_at,
    };
    broadcast(rest.id, 'waiter:updated', { request: formatted });
    return sendJson(res, 200, { request: formatted });
  }

  const sendBillMatch = path.match(/^\/api\/restaurants\/([^/]+)\/bills\/([^/]+)\/send$/);
  if (method === 'POST' && sendBillMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(sendBillMatch[1]));
    const billId = decodeURIComponent(sendBillMatch[2]);
    h.requireStaff(req, rest.id, ['owner', 'counter']);
    const body = await readJsonBody(req);

    const bill = db.prepare('SELECT * FROM bills WHERE id = ? AND restaurant_id = ?').get(billId, rest.id);
    if (!bill) throw new HttpError(404, 'Bill not found');
    if (bill.status === 'paid') throw new HttpError(409, 'Cannot modify an already paid bill');

    const now = new Date().toISOString();
    const notes = sanitizeText(body.notes ?? bill.notes, 200);
    const discount = Number(body.discountAmount ?? bill.discount_amount ?? 0);
    if (!Number.isFinite(discount) || discount < 0) throw new HttpError(400, 'Discount must be a non-negative number');

    db.exec('BEGIN');
    try {
      const ordersForBill = db.prepare(`
        SELECT * FROM orders
        WHERE restaurant_id = ? AND table_id = ? AND status != 'rejected'
          AND (billed_id IS NULL OR billed_id = ?)
        ORDER BY created_at ASC
      `).all(rest.id, bill.table_id, bill.id);
      if (ordersForBill.length === 0) throw new HttpError(400, 'No active orders to include in this bill');

      const totals = h.computeBillTotals(rest, ordersForBill, discount);
      const bindStmt = db.prepare('UPDATE orders SET billed_id = ? WHERE id = ?');
      for (const o of ordersForBill) bindStmt.run(bill.id, o.id);

      db.prepare(`
        UPDATE bills
        SET status = 'sent', subtotal = ?, vat_rate = ?, vat_amount = ?,
            service_charge_rate = ?, service_charge_amount = ?,
            discount_amount = ?, total_amount = ?, notes = ?, sent_at = COALESCE(sent_at, ?)
        WHERE id = ?
      `).run(
        totals.subtotal, totals.vatRate, totals.vatAmount,
        totals.serviceChargeRate, totals.serviceChargeAmount,
        totals.discountAmount, totals.totalAmount, notes, now, bill.id
      );
      h.syncTableOccupancy(rest.id, bill.table_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare('SELECT * FROM bills WHERE id = ?').get(bill.id);
    const linkedOrders = attachOrderItems(db, db.prepare('SELECT * FROM orders WHERE billed_id = ? ORDER BY created_at ASC').all(bill.id));
    const formatted = formatBill(updated, linkedOrders);
    broadcast(rest.id, 'bill:sent', { bill: formatted });
    return sendJson(res, 200, { bill: formatted });
  }

  const createTableBillMatch = path.match(/^\/api\/restaurants\/([^/]+)\/bills\/create-for-table\/(\d+)$/);
  if (method === 'POST' && createTableBillMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(createTableBillMatch[1]));
    const tbl = h.getTableOrThrow(rest.id, createTableBillMatch[2]);
    h.requireStaff(req, rest.id, ['owner', 'counter']);
    const body = await readJsonBody(req);
    const discount = Math.max(0, Number(body.discountAmount ?? 0) || 0);
    const notes = sanitizeText(body.notes || '', 200);

    const existing = db.prepare(`SELECT id FROM bills WHERE restaurant_id = ? AND table_id = ? AND status IN ('requested', 'sent') LIMIT 1`).get(rest.id, tbl.id);
    if (existing) throw new HttpError(409, 'An open bill already exists for this table');

    const ordersForBill = db.prepare(`SELECT * FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND status != 'rejected' ORDER BY created_at ASC`).all(rest.id, tbl.id);
    if (ordersForBill.length === 0) throw new HttpError(400, 'No active unbilled orders for this table');

    const totals = h.computeBillTotals(rest, ordersForBill, discount);
    const billId = `bill_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO bills (id, restaurant_id, table_id, table_number, status, subtotal, vat_rate, vat_amount, service_charge_rate, service_charge_amount, discount_amount, total_amount, notes, created_at, sent_at)
        VALUES (?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        billId, rest.id, tbl.id, tbl.table_number, totals.subtotal, totals.vatRate, totals.vatAmount,
        totals.serviceChargeRate, totals.serviceChargeAmount, totals.discountAmount, totals.totalAmount, notes, now, now
      );
      const bindStmt = db.prepare('UPDATE orders SET billed_id = ? WHERE id = ?');
      for (const o of ordersForBill) bindStmt.run(billId, o.id);
      h.syncTableOccupancy(rest.id, tbl.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const created = db.prepare('SELECT * FROM bills WHERE id = ?').get(billId);
    const formatted = formatBill(created, attachOrderItems(db, ordersForBill));
    broadcast(rest.id, 'bill:sent', { bill: formatted });
    return sendJson(res, 201, { bill: formatted });
  }

  const markPaidMatch = path.match(/^\/api\/restaurants\/([^/]+)\/bills\/([^/]+)\/mark-paid$/);
  if (method === 'POST' && markPaidMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(markPaidMatch[1]));
    const billId = decodeURIComponent(markPaidMatch[2]);
    h.requireStaff(req, rest.id, ['owner', 'counter']);
    const body = await readJsonBody(req);
    const paymentMethod = VALID_PAYMENT_METHODS.has(body.paymentMethod) ? body.paymentMethod : 'cash';

    const bill = db.prepare('SELECT * FROM bills WHERE id = ? AND restaurant_id = ?').get(billId, rest.id);
    if (!bill) throw new HttpError(404, 'Bill not found');
    if (bill.status === 'paid') throw new HttpError(409, 'Bill is already paid');

    const now = new Date().toISOString();
    const receiptNumber = `RCP-${bill.table_number}-${randomUUID().slice(0, 6).toUpperCase()}`;
    db.exec('BEGIN');
    try {
      if (bill.status === 'requested') {
        const ordersForBill = db.prepare(`SELECT * FROM orders WHERE restaurant_id = ? AND table_id = ? AND billed_id IS NULL AND status != 'rejected'`).all(rest.id, bill.table_id);
        if (ordersForBill.length > 0) {
          const bindStmt = db.prepare('UPDATE orders SET billed_id = ? WHERE id = ?');
          for (const o of ordersForBill) bindStmt.run(bill.id, o.id);
          const totals = h.computeBillTotals(rest, ordersForBill, bill.discount_amount);
          db.prepare(`
            UPDATE bills SET subtotal = ?, vat_amount = ?, service_charge_amount = ?, total_amount = ?, sent_at = COALESCE(sent_at, ?)
            WHERE id = ?
          `).run(totals.subtotal, totals.vatAmount, totals.serviceChargeAmount, totals.totalAmount, now, bill.id);
        }
      }
      db.prepare(`UPDATE bills SET status = 'paid', payment_method = ?, receipt_number = ?, paid_at = ? WHERE id = ?`)
        .run(paymentMethod, receiptNumber, now, bill.id);
      db.prepare(`UPDATE restaurant_tables SET session_reset_at = ? WHERE id = ?`).run(now, bill.table_id);
      h.syncTableOccupancy(rest.id, bill.table_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare('SELECT * FROM bills WHERE id = ?').get(bill.id);
    const linkedOrders = attachOrderItems(db, db.prepare('SELECT * FROM orders WHERE billed_id = ? ORDER BY created_at ASC').all(bill.id));
    const formatted = formatBill(updated, linkedOrders);
    broadcast(rest.id, 'bill:paid', { bill: formatted });
    return sendJson(res, 200, { bill: formatted });
  }

  // Partial Operational Shift Report for Counter (and Owner)
  const buildCounterReport = (rest, dateParam) => {
    const today = new Date().toISOString().slice(0, 10);
    const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateParam || '') ? dateParam : today;
    const prefix = `${dateStr}%`;

    const ordersRaw = db.prepare(`
      SELECT * FROM orders WHERE restaurant_id = ? AND created_at LIKE ? ORDER BY created_at DESC
    `).all(rest.id, prefix);
    const orders = attachOrderItems(db, ordersRaw);

    const billsRaw = db.prepare(`
      SELECT * FROM bills WHERE restaurant_id = ? AND (created_at LIKE ? OR paid_at LIKE ?) ORDER BY created_at DESC
    `).all(rest.id, prefix, prefix);
    const paidBills = billsRaw.filter((b) => b.status === 'paid' && String(b.paid_at || '').startsWith(dateStr));
    const openBills = billsRaw.filter((b) => b.status !== 'paid');

    const statusCounts = {
      pending_approval: 0, accepted: 0, preparing: 0, ready: 0, completed: 0, rejected: 0,
    };
    for (const o of orders) statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;

    const paymentBreakdown = {
      bkash: { count: 0, total: 0 },
      nagad: { count: 0, total: 0 },
      card: { count: 0, total: 0 },
      cash: { count: 0, total: 0 },
    };
    let totalCollected = 0;
    let totalDiscount = 0;
    let totalVat = 0;
    let totalService = 0;
    for (const b of paidBills) {
      totalCollected = round2(totalCollected + Number(b.total_amount || 0));
      totalDiscount = round2(totalDiscount + Number(b.discount_amount || 0));
      totalVat = round2(totalVat + Number(b.vat_amount || 0));
      totalService = round2(totalService + Number(b.service_charge_amount || 0));
      if (b.payment_method && paymentBreakdown[b.payment_method]) {
        paymentBreakdown[b.payment_method].count += 1;
        paymentBreakdown[b.payment_method].total = round2(paymentBreakdown[b.payment_method].total + Number(b.total_amount || 0));
      }
    }

    return {
      date: dateStr,
      generatedAt: new Date().toISOString(),
      restaurant: formatRestaurant(rest),
      summary: {
        totalOrders: orders.length,
        statusCounts,
        paidBillsCount: paidBills.length,
        openBillsCount: openBills.length,
        totalCollected,
        totalDiscount,
        totalVat,
        totalService,
      },
      paymentBreakdown,
      orders,
      paidBills: paidBills.map((b) => formatBill(b, [])),
    };
  };

  const counterReportMatch = path.match(/^\/api\/restaurants\/([^/]+)\/counter\/report$/);
  if (method === 'GET' && counterReportMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(counterReportMatch[1]));
    h.requireStaff(req, rest.id, ['counter', 'owner']);
    return sendJson(res, 200, buildCounterReport(rest, url.searchParams.get('date')));
  }

  const counterCsvMatch = path.match(/^\/api\/restaurants\/([^/]+)\/counter\/report\.csv$/);
  if (method === 'GET' && counterCsvMatch) {
    const rest = h.getRestaurantOrThrow(decodeURIComponent(counterCsvMatch[1]));
    h.requireStaff(req, rest.id, ['counter', 'owner']);
    const report = buildCounterReport(rest, url.searchParams.get('date'));
    const csvSafe = (v) => {
      const s = String(v ?? '');
      const needsPrefix = /^[=+\-@\t\r]/.test(s);
      return `"${(needsPrefix ? `'${s}` : s).replace(/"/g, '""')}"`;
    };
    const lines = [
      `Counter Shift Report - ${report.restaurant.name} (${report.date})`,
      'OrderID,ReceivedAt,Table,Customer,Status,HandledBy,HandledRole,HandledAt,Reason,Subtotal,Items',
      ...report.orders.map((o) => [
        o.id, o.createdAt, o.tableNumber, o.customerName, o.status,
        o.handledByName, o.handledByRole, o.handledAt, o.rejectionReason,
        o.subtotal, o.items.map((i) => `${i.quantity}x ${i.itemName}`).join(' | '),
      ].map(csvSafe).join(',')),
    ];
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${rest.slug}-counter-report-${report.date}.csv"`,
    });
    return res.end(lines.join('\n'));
  }

  return false;
}
