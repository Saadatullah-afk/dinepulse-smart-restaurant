import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { ensureShahiBanglaMenu } from './seed-shahi.js';
import { hashPin } from './helpers.js';
export { seedIfEmpty } from './seed-base.js';

export function resolveDefaultDbPath() {
  if (process.env.DINEPULSE_DB_PATH) return process.env.DINEPULSE_DB_PATH;
  if (process.env.VERCEL) return join(tmpdir(), 'dinepulse.db');
  return resolve('data', 'dinepulse.db');
}

export function openDatabase(dbPath = resolveDefaultDbPath()) {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    try {
      db.exec('PRAGMA journal_mode = WAL;');
    } catch {
      // Fallback safely if filesystem does not support WAL
    }
  }
  initSchema(db);

  const restCols = db.prepare(`PRAGMA table_info(restaurants)`).all();
  if (!restCols.some((c) => c.name === 'address')) {
    db.exec(`ALTER TABLE restaurants ADD COLUMN address TEXT NOT NULL DEFAULT ''`);
  }
  if (!restCols.some((c) => c.name === 'phone')) {
    db.exec(`ALTER TABLE restaurants ADD COLUMN phone TEXT NOT NULL DEFAULT ''`);
  }
  if (!restCols.some((c) => c.name === 'hero_image')) {
    db.exec(`ALTER TABLE restaurants ADD COLUMN hero_image TEXT NOT NULL DEFAULT ''`);
  }
  if (!restCols.some((c) => c.name === 'is_demo')) {
    db.exec(`ALTER TABLE restaurants ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0`);
    db.exec(`UPDATE restaurants SET is_demo = 1 WHERE id IN ('rest_dawat', 'rest_ember')`);
  }
  if (!restCols.some((c) => c.name === 'bangla_qr_image')) {
    db.exec(`ALTER TABLE restaurants ADD COLUMN bangla_qr_image TEXT NOT NULL DEFAULT ''`);
  }
  if (!restCols.some((c) => c.name === 'quick_filters_json')) {
    db.exec(`ALTER TABLE restaurants ADD COLUMN quick_filters_json TEXT NOT NULL DEFAULT '["Vegetarian","Spicy"]'`);
  }

  const cols = db.prepare(`PRAGMA table_info(menu_items)`).all();
  if (!cols.some((c) => c.name === 'image_url')) {
    db.exec(`ALTER TABLE menu_items ADD COLUMN image_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!cols.some((c) => c.name === 'tags_json')) {
    db.exec(`ALTER TABLE menu_items ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'`);
  }

  const existingPhotos = db.prepare(`SELECT id, art_key, image_url FROM menu_items WHERE image_url = '' OR image_url IS NULL`).all();
  const updImg = db.prepare(`UPDATE menu_items SET image_url = ? WHERE id = ?`);
  const exactSeedPhotoMap = {
    menu_d_kacchi: '/images/food/biryani.jpg',
    menu_d_chicken_roast: '/images/food/kalabhuna_platter.jpg',
    menu_d_fuchka: '/images/food/fuchka.jpg',
    menu_d_beef_tehari: '/images/food/tehari.jpg',
    menu_d_paneer_tikka: '/images/food/kebab.jpg',
    menu_d_borhani: '/images/food/drink.jpg',
    menu_d_mango_lassi: '/images/food/mango_lassi.jpg',
    menu_d_falooda: '/images/food/dessert.jpg',
    menu_e_ramen: '/images/food/ramen.jpg',
    menu_e_steak: '/images/food/grill.jpg',
    menu_e_dumplings: '/images/food/dumpling.jpg',
    menu_e_yuzu: '/images/food/yuzu.jpg',
    menu_e_matcha: '/images/food/matcha.jpg',
    menu_sb_beef_khichuri: '/images/food/khichuri.jpg',
    menu_sb_egg_khichuri: '/images/food/bhuna_khichuri.jpg',
    menu_sb_kala_bhuna: '/images/food/kalabhuna.jpg',
    menu_sb_duck_bhuna: '/images/food/duck.jpg',
    menu_sb_morog_polao: '/images/food/roast.jpg',
    menu_sb_dal_khashi: '/images/food/dal_khashi.jpg',
    menu_sb_kalabhuna_combo: '/images/food/dal.jpg',
    menu_sb_bhorta_platter: '/images/food/bhorta_platter.jpg',
    menu_sb_plain_rice: '/images/food/rice.jpg',
    menu_sb_mezbani_dal: '/images/food/dal.jpg',
    menu_sb_alu_bhorta: '/images/food/bhorta.jpg',
    menu_sb_veg_bhaji: '/images/food/bhaji.jpg',
    menu_sb_firni: '/images/food/firni.jpg',
    menu_sb_sweet_lassi: '/images/food/lassi.jpg',
  };
  for (const row of existingPhotos) {
    updImg.run(exactSeedPhotoMap[row.id] || `/images/food/${row.art_key || 'plate'}.jpg`, row.id);
  }
  const tblCols = db.prepare(`PRAGMA table_info(restaurant_tables)`).all();
  if (!tblCols.some((c) => c.name === 'session_reset_at')) {
    db.exec(`ALTER TABLE restaurant_tables ADD COLUMN session_reset_at TEXT NOT NULL DEFAULT ''`);
  }

  const ordCols = db.prepare(`PRAGMA table_info(orders)`).all();
  if (!ordCols.some((c) => c.name === 'handled_by_name')) {
    db.exec(`ALTER TABLE orders ADD COLUMN handled_by_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!ordCols.some((c) => c.name === 'handled_by_role')) {
    db.exec(`ALTER TABLE orders ADD COLUMN handled_by_role TEXT NOT NULL DEFAULT ''`);
  }
  if (!ordCols.some((c) => c.name === 'handled_at')) {
    db.exec(`ALTER TABLE orders ADD COLUMN handled_at TEXT NOT NULL DEFAULT ''`);
  }

  const empCols = db.prepare(`PRAGMA table_info(employees)`).all();
  if (!empCols.some((c) => c.name === 'pin_hash')) {
    db.exec(`ALTER TABLE employees ADD COLUMN pin_hash TEXT NOT NULL DEFAULT ''`);
  }
  if (!empCols.some((c) => c.name === 'username')) {
    db.exec(`ALTER TABLE employees ADD COLUMN username TEXT NOT NULL DEFAULT ''`);
  }
  migrateEmployeePins(db);
  migrateEmployeeUsernames(db);
  migrateDrinkAndDessertCustomizations(db);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_username_lower ON employees(LOWER(username)) WHERE username != ''`);
  ensureShahiBanglaMenu(db);
  return db;
}

export function migrateDrinkAndDessertCustomizations(db) {
  const rows = db.prepare(`SELECT id, category, price, customizations_json FROM menu_items`).all();
  const upd = db.prepare(`UPDATE menu_items SET customizations_json = ? WHERE id = ?`);
  for (const r of rows) {
    const cat = String(r.category || '').toLowerCase();
    const isDrink = cat.includes('drink') || cat.includes('mocktail') || cat.includes('juice') || cat.includes('shake') || cat.includes('beverage') || cat.includes('tea') || cat.includes('coffee') || cat.includes('smoothie');
    const isDessert = cat.includes('dessert') || cat.includes('sweet') || cat.includes('cake') || cat.includes('ice cream');
    if (!isDrink && !isDessert) continue;
    let parsed = null;
    try { parsed = JSON.parse(r.customizations_json || '{}'); } catch { parsed = null; }
    if (!parsed) continue;
    const hasBogusSpice = Array.isArray(parsed.spices) && parsed.spices.length === 3 && parsed.spices.includes('Mild') && parsed.spices.includes('Spicy');
    const hasBogusSauce = Array.isArray(parsed.addons) && parsed.addons.length === 1 && String(parsed.addons[0]?.name || '').toLowerCase() === 'extra sauce';
    if (!hasBogusSpice && !hasBogusSauce) continue;
    const next = {
      sizes: Array.isArray(parsed.sizes) && parsed.sizes.length ? parsed.sizes : [
        { name: isDrink ? 'Regular Glass' : 'Single', delta: 0 },
        { name: isDrink ? 'Large Glass' : 'Double', delta: Math.round(Number(r.price || 0) * 0.35) },
      ],
      spices: hasBogusSpice ? (isDrink ? ['Regular Ice', 'Less Ice', 'No Ice'] : ['Classic Sweet', 'Less Sweet']) : (parsed.spices || []),
      addons: hasBogusSauce ? [] : (parsed.addons || []),
    };
    upd.run(JSON.stringify(next), r.id);
  }
}

export function migrateEmployeeUsernames(db) {
  const rows = db.prepare(`
    SELECT e.id, e.role, e.username, r.slug
    FROM employees e
    JOIN restaurants r ON r.id = e.restaurant_id
    WHERE e.username = '' OR e.username IS NULL
    ORDER BY e.created_at ASC, e.id ASC
  `).all();
  if (!rows.length) return;
  const taken = new Set(
    db.prepare(`SELECT LOWER(username) AS u FROM employees WHERE username != ''`).all().map((x) => x.u)
  );
  const upd = db.prepare(`UPDATE employees SET username = ? WHERE id = ?`);
  for (const r of rows) {
    const base = `${String(r.slug || 'staff').toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}.${r.role}`;
    let candidate = base;
    let suffix = 2;
    while (taken.has(candidate.toLowerCase())) {
      candidate = `${base}${suffix}`;
      suffix += 1;
    }
    taken.add(candidate.toLowerCase());
    upd.run(candidate, r.id);
  }
}

export function migrateEmployeePins(db) {
  const rows = db.prepare(`SELECT id, pin, pin_hash FROM employees WHERE (pin_hash = '' OR pin_hash IS NULL) AND pin != ''`).all();
  if (!rows.length) return;
  const upd = db.prepare(`UPDATE employees SET pin_hash = ?, pin = '' WHERE id = ?`);
  for (const r of rows) {
    upd.run(hashPin(r.pin), r.id);
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '',
      cuisine TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT '৳',
      vat_rate REAL NOT NULL DEFAULT 5.0,
      service_charge_rate REAL NOT NULL DEFAULT 10.0,
      accent_color TEXT NOT NULL DEFAULT '#E85D26',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      hero_image TEXT NOT NULL DEFAULT '',
      bangla_qr_image TEXT NOT NULL DEFAULT '',
      quick_filters_json TEXT NOT NULL DEFAULT '["Vegetarian","Spicy"]',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurant_tables (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      label TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'available',
      session_reset_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(restaurant_id, table_number)
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK(role IN ('owner', 'counter', 'kitchen', 'waiter')),
      pin TEXT NOT NULL DEFAULT '',
      pin_hash TEXT NOT NULL DEFAULT '',
      on_duty INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_sessions (
      token TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL CHECK(price >= 0),
      prep_time_mins INTEGER NOT NULL DEFAULT 15,
      art_key TEXT NOT NULL DEFAULT 'plate',
      image_url TEXT NOT NULL DEFAULT '',
      is_veg INTEGER NOT NULL DEFAULT 0,
      is_spicy INTEGER NOT NULL DEFAULT 0,
      is_popular INTEGER NOT NULL DEFAULT 0,
      available INTEGER NOT NULL DEFAULT 1,
      tags_json TEXT NOT NULL DEFAULT '[]',
      customizations_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bills (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('requested', 'sent', 'paid')),
      subtotal REAL NOT NULL DEFAULT 0,
      vat_rate REAL NOT NULL DEFAULT 0,
      vat_amount REAL NOT NULL DEFAULT 0,
      service_charge_rate REAL NOT NULL DEFAULT 0,
      service_charge_amount REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT,
      receipt_number TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      sent_at TEXT,
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      customer_name TEXT NOT NULL DEFAULT 'Table Guest',
      status TEXT NOT NULL CHECK(status IN ('pending_approval', 'accepted', 'preparing', 'ready', 'completed', 'rejected')),
      rejection_reason TEXT NOT NULL DEFAULT '',
      handled_by_name TEXT NOT NULL DEFAULT '',
      handled_by_role TEXT NOT NULL DEFAULT '',
      handled_at TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      billed_id TEXT REFERENCES bills(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id TEXT REFERENCES menu_items(id) ON DELETE SET NULL,
      item_name TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      selected_size TEXT NOT NULL DEFAULT 'Regular',
      selected_spice TEXT NOT NULL DEFAULT 'Medium',
      addons_json TEXT NOT NULL DEFAULT '[]',
      addon_total REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS waiter_requests (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      request_type TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'resolved')),
      assigned_employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
      assigned_employee_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_scores (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      player_name TEXT NOT NULL DEFAULT 'Table Squad',
      game_type TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      bill_id TEXT REFERENCES bills(id) ON DELETE SET NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_images (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS table_cart_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
      menu_item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
      item_name TEXT NOT NULL,
      unit_price REAL NOT NULL,
      selected_size TEXT NOT NULL DEFAULT 'Regular',
      selected_spice TEXT NOT NULL DEFAULT 'Standard',
      addons_json TEXT NOT NULL DEFAULT '[]',
      addon_total REAL NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL CHECK(quantity > 0 AND quantity <= 50),
      notes TEXT NOT NULL DEFAULT '',
      added_by TEXT NOT NULL DEFAULT 'Table Guest',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}
