# DinePulse — Smart Restaurant Management & Interactive Dining Platform

**Live Demo:** [https://dinepulse-mu.vercel.app](https://dinepulse-mu.vercel.app)

DinePulse is a zero-dependency, multi-tenant smart restaurant platform built with Node.js, built-in SQLite (`node:sqlite`), Server-Sent Events (SSE), and a progressive web app (PWA) frontend. It connects diners, counter staff, kitchen teams, waiters, and restaurant owners in one real-time workflow — from signed table QR scanning and shared group ordering to kitchen preparation, waiter assistance, and digital receipts.

---

## Live Links

| View | URL |
| :--- | :--- |
| **Platform Hub & Demo Selector** | [https://dinepulse-mu.vercel.app](https://dinepulse-mu.vercel.app) |
| **Register New Restaurant** | [https://dinepulse-mu.vercel.app/register](https://dinepulse-mu.vercel.app/register) |
| **Staff & Owner Login** | [https://dinepulse-mu.vercel.app/staff](https://dinepulse-mu.vercel.app/staff) |
| **Demo Customer View (Dawat-e-Bangla Bistro)** | [https://dinepulse-mu.vercel.app/r/dawat-e-bangla?table=1](https://dinepulse-mu.vercel.app/r/dawat-e-bangla?table=1) |
| **Demo Owner Portal** | [https://dinepulse-mu.vercel.app/r/dawat-e-bangla/owner](https://dinepulse-mu.vercel.app/r/dawat-e-bangla/owner) |

> **Deployment Note:** The hosted Vercel preview runs on serverless functions with `/tmp/dinepulse.db` SQLite storage (no external database attached), so newly created restaurants and active sessions only persist within warm serverless instances, while the pre-seeded demo restaurants always load out of the box.

---

## Key Features

### Customer Dining Experience
- **Table QR & Shared Group Cart:** Diners scan signed per-table QR links to browse the menu, customize sizes, spice levels, and add-ons, and collaborate in a shared live table cart.
- **Smart Menu Filtering & Categorization:** Grouped menu sections, customizable quick-filter tags, dietary/spice indicators, and served dish photography (`/images/food/*` plus custom uploaded images).
- **Live Order Tracking & Waiter Calls:** Real-time status progression from order placement through counter approval, kitchen prep, and table delivery, plus one-tap waiter assistance.
- **Waiting-Time Mini-Games & Leaderboard:** Built-in interactive games with a per-restaurant leaderboard while food is prepared.
- **Digital Billing & Receipts:** Automatic VAT and service-charge calculation, Bangla QR / digital / cash payment flows (automatically notifying waiters to collect cash), downloadable/printable receipts, and post-meal feedback.

### Staff, Kitchen & Owner Operations
- **Multi-Tenant Username + PIN/Password Login:** Staff sign in directly without picking a restaurant from a dropdown, backed by scrypt credential hashing, HttpOnly session cookies, and rate-limit lockout protection.
- **Counter Portal (`/counter`):** Approve or reject incoming table orders, track dining sessions, and review counter shift reports.
- **Kitchen Display (`/kitchen`):** Real-time order ticket queue with prep timestamps and status transitions.
- **Waiter Floor View (`/waiter`):** Live table status, assistance alerts, dish serving updates, and cash-collection notifications.
- **Owner Dashboard (`/owner`):** Menu CRUD with local PNG image uploads, table & signed QR management, Bangla QR payment setup, staff account & duty-status management, and live operational tracking.

---

## Architecture & Tech Stack

- **Runtime & Backend:** Node.js (`24.x`), native `node:http`, zero third-party npm runtime dependencies
- **Database:** Built-in `node:sqlite` (`DatabaseSync`) with WAL mode locally and `/tmp/dinepulse.db` fallback on Vercel serverless
- **Real-Time Updates:** Server-Sent Events (`/api/events`) for local/persistent hosts with graceful serverless polling fallback
- **Security:** Scrypt PIN/password hashing, HMAC-signed table QR tokens, `HttpOnly; SameSite=Lax` cookies, login brute-force throttling, strict tenant isolation, and security headers (`X-Frame-Options`, `X-Content-Type-Options`)
- **Frontend:** Vanilla ES modules (`public/js/`), responsive CSS (`public/styles.css`, `public/styles-views.css`), PWA manifest & service worker (`public/sw.js`), pure-JS SVG QR generator (`src/qr.js`)

---

## Project Structure

```text
├── api/index.js             # Vercel serverless function entry point
├── src/
│   ├── server.js            # Local HTTP server entry point
│   ├── app.js               # Core request router, SSE & static handler
│   ├── db.js                # SQLite schema & migrations
│   ├── routes-public.js     # Health, SSE, auth & bootstrap routes
│   ├── routes-customer.js   # Cart, orders, waiter calls, billing & games
│   ├── routes-staff.js      # Counter, kitchen & waiter workflows
│   ├── routes-owner.js      # Owner analytics, menu, tables, uploads & staff
│   ├── helpers.js           # Crypto, validation, cookies & DB helpers
│   ├── qr.js                # Pure-JS SVG QR code generator
│   ├── seed-base.js         # Pre-seeded demo restaurants
│   └── seed-shahi.js        # Shahi Bangla menu data
├── public/                  # PWA frontend (HTML, CSS, ES modules, food images)
├── tests/sqa.test.js        # 19 automated SQA integration & security tests
└── vercel.json              # Vercel function & SPA rewrite configuration
```

---

## Running Locally

**Prerequisites:** Node.js `24.x` or newer (no `npm install` dependencies required).

```bash
# Start the server (defaults to http://localhost:3000)
npm start

# Run the automated SQA test suite
npm test
```

### Demo Credentials
Pre-seeded demo restaurants (`dawat-e-bangla` and `spice-and-ember`) include sample staff PINs for evaluation:
- **Owner:** `1111`
- **Counter:** `2222`
- **Kitchen:** `3333`
- **Waiter:** `4444`

---

## Verification

All **19** automated tests in `tests/sqa.test.js` (`npm test`) verify the full dining lifecycle, multi-tenant data isolation, signed QR enforcement, scrypt/cookie authentication, image validation, live shared table carts, and Vercel SPA rewrite configuration.
