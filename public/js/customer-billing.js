import { esc, shortId, fmtMoney } from './art.js';
import { t } from './i18n.js';
import { icon, starIcon } from './icons.js';

export function renderBillingTab(ctx) {
  const { getState, cs } = ctx;
  const { restaurant, tableNumber, tableState } = getState();
  const openBill = tableState?.openBill;
  const paidReceipt = tableState?.paidReceipt;
  const tab = tableState?.runningTab;
  const banglaQrUrl = tableState?.restaurantBanglaQr || restaurant.banglaQrImage || '';

  if (paidReceipt) {
    const alreadyRated = cs.feedbackSubmittedForBill.has(paidReceipt.id);
    return `
      <div class="bill-paper">
        <div style="text-align:center;border-bottom:2px dashed var(--border);padding-bottom:14px;margin-bottom:14px;">
          <span class="badge badge-green" style="margin-bottom:8px;">${icon('check', 14)} ${esc(t('paymentConfirmed'))}</span>
          <h2 style="margin:0;">${esc(restaurant.name)}</h2>
          <p style="margin:2px 0;color:var(--text-muted);font-size:0.86rem;">${esc(t('digitalReceipt'))} • ${esc(t('table'))} ${tableNumber}</p>
          <strong style="font-size:0.9rem;">#${esc(paidReceipt.receiptNumber)}</strong>
        </div>

        ${paidReceipt.orders.map((ord) => `
          <div style="margin-bottom:8px;">
            ${ord.items.map((it) => `
              <div class="bill-row">
                <span>${it.quantity}× ${esc(it.itemName)} <small style="color:var(--text-muted);">(${esc(it.selectedSize)})</small></span>
                <span>${fmtMoney(restaurant.currency, it.lineTotal)}</span>
              </div>
            `).join('')}
          </div>
        `).join('')}

        <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:10px;">
          <div class="bill-row"><span>Subtotal</span><span>${fmtMoney(restaurant.currency, paidReceipt.subtotal)}</span></div>
          <div class="bill-row"><span>VAT (${paidReceipt.vatRate}%)</span><span>${fmtMoney(restaurant.currency, paidReceipt.vatAmount)}</span></div>
          <div class="bill-row"><span>Service (${paidReceipt.serviceChargeRate}%)</span><span>${fmtMoney(restaurant.currency, paidReceipt.serviceChargeAmount)}</span></div>
          ${paidReceipt.discountAmount > 0 ? `<div class="bill-row" style="color:var(--green);"><span>Discount</span><span>−${fmtMoney(restaurant.currency, paidReceipt.discountAmount)}</span></div>` : ''}
          <div class="bill-row total"><span>Paid (${esc(paidReceipt.paymentMethod?.toUpperCase())})</span><span>${fmtMoney(restaurant.currency, paidReceipt.totalAmount)}</span></div>
        </div>

        <p style="text-align:center;color:var(--text-muted);font-size:0.82rem;margin:10px 0 14px;">
          ${new Date(paidReceipt.paidAt).toLocaleString()}
        </p>

        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-bottom:18px;">
          <button class="btn btn-secondary btn-sm" id="download-receipt-btn">${icon('download', 14)} ${esc(t('downloadReceipt'))}</button>
          <button class="btn btn-secondary btn-sm" id="print-receipt-btn">${icon('printer', 14)} ${esc(t('printReceipt'))}</button>
          <button class="btn btn-primary btn-sm" id="new-session-btn">${esc(t('newSession'))}</button>
        </div>

        <div style="border-top:1px solid var(--border);padding-top:14px;">
          <h4 style="margin:0 0 6px;">Rate your dining experience</h4>
          ${alreadyRated ? `<p class="badge badge-green">Thank you for your ${cs.feedbackRating}-star feedback.</p>` : `
            <div style="margin-bottom:8px;display:flex;gap:4px;">
              ${[1, 2, 3, 4, 5].map((n) => `
                <button type="button" class="star-btn ${n <= cs.feedbackRating ? 'active' : ''}" data-rate-star="${n}" aria-label="Rate ${n} stars">${starIcon(n <= cs.feedbackRating, 24)}</button>
              `).join('')}
            </div>
            <div style="display:flex;gap:8px;">
              <input id="feedback-comment" class="form-control" placeholder="Share a compliment or suggestion..." value="${esc(cs.feedbackComment)}" />
              <button id="submit-feedback-btn" class="btn btn-primary btn-sm">Submit</button>
            </div>
          `}
        </div>
      </div>
    `;
  }

  if (openBill) {
    return `
      <div class="bill-paper">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <h2 style="margin:0;">${esc(t('table'))} ${tableNumber} Bill</h2>
            <span style="font-size:0.84rem;color:var(--text-muted);">#${esc(shortId(openBill.id))}</span>
          </div>
          <span class="badge ${openBill.status === 'sent' ? 'badge-green' : 'badge-amber'}">
            ${openBill.status === 'sent' ? 'Ready to Pay' : 'Preparing Bill'}
          </span>
        </div>

        ${openBill.orders.map((ord) => `
          <div style="margin-bottom:8px;">
            ${ord.items.map((it) => `
              <div class="bill-row">
                <span>${it.quantity}× ${esc(it.itemName)} <small style="color:var(--text-muted);">(${esc(it.selectedSize)})</small></span>
                <span>${fmtMoney(restaurant.currency, it.lineTotal)}</span>
              </div>
            `).join('')}
          </div>
        `).join('')}

        <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:10px;">
          <div class="bill-row"><span>Subtotal</span><span>${fmtMoney(restaurant.currency, openBill.subtotal)}</span></div>
          <div class="bill-row"><span>VAT (${openBill.vatRate}%)</span><span>${fmtMoney(restaurant.currency, openBill.vatAmount)}</span></div>
          <div class="bill-row"><span>Service (${openBill.serviceChargeRate}%)</span><span>${fmtMoney(restaurant.currency, openBill.serviceChargeAmount)}</span></div>
          ${openBill.discountAmount > 0 ? `<div class="bill-row" style="color:var(--green);"><span>Discount</span><span>−${fmtMoney(restaurant.currency, openBill.discountAmount)}</span></div>` : ''}
          <div class="bill-row total"><span>Grand Total</span><span>${fmtMoney(restaurant.currency, openBill.totalAmount)}</span></div>
        </div>

        <div style="margin-top:12px;padding:10px 12px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border);">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span style="font-size:0.84rem;font-weight:700;">${esc(t('splitBill'))}</span>
            <div style="display:flex;gap:5px;">
              ${[1, 2, 3, 4].map((n) => `
                <button type="button" class="cat-pill ${cs.splitCount === n ? 'active' : ''}" style="padding:4px 10px;font-size:0.78rem;" data-split-n="${n}">
                  ${n === 1 ? 'Full' : `÷ ${n}`}
                </button>
              `).join('')}
            </div>
          </div>
          ${cs.splitCount > 1 ? `
            <div style="margin-top:8px;font-size:0.9rem;color:var(--accent-dark);font-weight:800;">
              Per person: ${fmtMoney(restaurant.currency, openBill.totalAmount / cs.splitCount)}
            </div>
          ` : ''}
        </div>

        <div style="margin-top:16px;">
          <h4 style="margin:0 0 8px;">Select Payment Method</h4>
          <div class="pay-methods">
            <button type="button" class="pay-method-btn ${cs.selectedPayMethod === 'bkash' ? 'active' : ''}" data-pay-method="bkash">${icon('wallet', 18)}<span>bKash</span></button>
            <button type="button" class="pay-method-btn ${cs.selectedPayMethod === 'nagad' ? 'active' : ''}" data-pay-method="nagad">${icon('wallet', 18)}<span>Nagad</span></button>
            <button type="button" class="pay-method-btn ${cs.selectedPayMethod === 'card' ? 'active' : ''}" data-pay-method="card">${icon('card', 18)}<span>Card</span></button>
            <button type="button" class="pay-method-btn ${cs.selectedPayMethod === 'cash' ? 'active' : ''}" data-pay-method="cash">${icon('banknote', 18)}<span>Cash</span></button>
          </div>

          ${cs.selectedPayMethod !== 'cash' ? `
            <div class="bangla-qr-card">
              <div class="bangla-qr-head">
                <strong>Bangla QR Payment</strong>
                <span class="badge badge-accent">${esc(cs.selectedPayMethod === 'bkash' ? 'bKash' : cs.selectedPayMethod === 'nagad' ? 'Nagad' : 'Card')}</span>
              </div>
              ${banglaQrUrl ? `
                <div class="bangla-qr-frame">
                  <img src="${esc(banglaQrUrl)}" alt="${esc(restaurant.name)} Bangla QR" />
                </div>
                <p style="margin:8px 0 0;font-size:0.84rem;color:var(--text-muted);">
                  Scan this Bangla QR with your ${esc(cs.selectedPayMethod === 'bkash' ? 'bKash' : cs.selectedPayMethod === 'nagad' ? 'Nagad' : 'banking/card')} app to pay <strong>${fmtMoney(restaurant.currency, openBill.totalAmount)}</strong>.
                </p>
              ` : `
                <div style="padding:16px;border-radius:10px;background:var(--amber-soft);color:#92400e;font-size:0.85rem;">
                  This restaurant has not uploaded a Bangla QR yet. Please ask a waiter for payment details or choose Cash.
                </div>
              `}
            </div>
          ` : `
            <div style="padding:12px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border);margin-bottom:12px;font-size:0.86rem;color:var(--text-muted);text-align:center;">
              Pay <strong>${fmtMoney(restaurant.currency, openBill.totalAmount)}</strong> in cash to your waiter or at the counter.
            </div>
          `}

          ${openBill.status === 'requested' ? `
            <div style="margin-top:12px;padding:12px 14px;border-radius:12px;background:var(--amber-soft);color:#92400e;text-align:center;">
              <strong>Bill Request Sent to Counter</strong>
              <p style="margin:4px 0 0;font-size:0.84rem;">Our cashier is finalizing your bill. Payment confirmation will unlock automatically.</p>
            </div>
          ` : `
            <div style="display:grid;gap:10px;">
              <button id="confirm-pay-btn" class="btn btn-success btn-lg">
                ${icon(cs.selectedPayMethod === 'cash' ? 'bell' : 'check', 18)}
                ${cs.selectedPayMethod === 'cash'
                  ? `Pay ${fmtMoney(restaurant.currency, openBill.totalAmount)} in Cash &amp; Notify Waiter`
                  : esc(t('payNow', { amount: fmtMoney(restaurant.currency, openBill.totalAmount) }))}
              </button>
              <button id="ask-payment-help-btn" class="btn btn-secondary">
                ${icon('bell', 16)} ${esc(t('askPaymentHelp'))}
              </button>
            </div>
          `}
        </div>
      </div>
    `;
  }

  return `
    <div class="bill-paper">
      <h2 style="margin:0 0 6px;">${esc(t('table'))} ${tableNumber} ${esc(t('runningTab'))}</h2>
      ${tab.orderCount === 0 ? `
        <div style="text-align:center;padding:24px 0;color:var(--text-muted);">
          <p style="margin:0 0 12px;">No unbilled orders on Table ${tableNumber} yet.</p>
          <button class="btn btn-primary" data-jump-tab="menu">${esc(t('exploreMenu'))}</button>
        </div>
      ` : `
        <div style="padding:14px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border);margin-bottom:14px;">
          <div class="bill-row"><span>Active Orders</span><strong>${tab.orderCount}</strong></div>
          <div class="bill-row"><span>Subtotal</span><span>${fmtMoney(restaurant.currency, tab.subtotal)}</span></div>
          <div class="bill-row"><span>VAT (${tab.vatRate}%)</span><span>${fmtMoney(restaurant.currency, tab.vatAmount)}</span></div>
          <div class="bill-row"><span>Service (${tab.serviceChargeRate}%)</span><span>${fmtMoney(restaurant.currency, tab.serviceChargeAmount)}</span></div>
          <div class="bill-row total"><span>Estimated Bill</span><span>${fmtMoney(restaurant.currency, tab.estimatedTotal)}</span></div>
        </div>
        <button id="request-bill-btn" class="btn btn-primary btn-lg" style="width:100%;">
          ${icon('receipt', 18)} ${esc(t('requestBill'))}
        </button>
      `}
    </div>
  `;
}
