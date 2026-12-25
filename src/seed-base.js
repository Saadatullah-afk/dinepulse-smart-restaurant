import { randomUUID } from 'node:crypto';
import { ensureShahiBanglaMenu } from './seed-shahi.js';

export function seedIfEmpty(db) {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM restaurants').get();
  if (existing.cnt > 0) return;

  const now = new Date().toISOString();
  const r1Id = 'rest_dawat';
  const r2Id = 'rest_ember';

  const insertRestaurant = db.prepare(`
    INSERT INTO restaurants (id, slug, name, tagline, cuisine, currency, vat_rate, service_charge_rate, accent_color, address, phone, hero_image, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  insertRestaurant.run(
    r1Id, 'dawat-e-bangla', 'Dawat-e-Bangla Bistro',
    'Heritage Dhaka Flavors - Smart Table Dining', 'Bengali & Mughlai Fusion',
    '৳', 5.0, 10.0, '#E85D26', 'House 14, Road 11, Banani, Dhaka', '+880 1700-100200', '/images/food/hero_dawat.jpg', now
  );
  insertRestaurant.run(
    r2Id, 'spice-and-ember', 'Spice & Ember Kitchen',
    'Wood-Fired Grill & Pan-Asian Bowls', 'Pan-Asian & Grill',
    '৳', 7.5, 5.0, '#0F766E', 'Level 3, Gulshan Avenue, Dhaka', '+880 1700-300400', '/images/food/hero_ember.jpg', now
  );

  const insertTable = db.prepare(`
    INSERT INTO restaurant_tables (id, restaurant_id, table_number, label, capacity, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const [id, num, label, cap, st] of [
    ['tbl_d_1', 1, 'Window Booth 1', 4, 'occupied'],
    ['tbl_d_2', 2, 'Garden Table 2', 2, 'available'],
    ['tbl_d_3', 3, 'Family Lounge 3', 6, 'occupied'],
    ['tbl_d_4', 4, 'Center Table 4', 4, 'available'],
    ['tbl_d_5', 5, 'Chef Counter 5', 2, 'available'],
    ['tbl_d_6', 6, 'Terrace VIP 6', 8, 'available']
  ]) {
    insertTable.run(id, r1Id, num, label, cap, st, now);
  }

  for (const [id, num, label, cap, st] of [
    ['tbl_e_1', 1, 'Ember Booth 1', 4, 'occupied'],
    ['tbl_e_2', 2, 'Bamboo Corner 2', 2, 'available'],
    ['tbl_e_3', 3, 'Wok Bar 3', 4, 'available'],
    ['tbl_e_4', 4, 'Patio Table 4', 6, 'available']
  ]) {
    insertTable.run(id, r2Id, num, label, cap, st, now);
  }

  const insertEmp = db.prepare(`
    INSERT INTO employees (id, restaurant_id, name, role, pin, on_duty, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const [id, name, role, pin, duty] of [
    ['emp_d_owner', 'Tariq Rahman', 'owner', '1111', 1],
    ['emp_d_counter', 'Nadia Karim', 'counter', '2222', 1],
    ['emp_d_kitchen', 'Chef Farhan', 'kitchen', '3333', 1],
    ['emp_d_waiter1', 'Rahim Mia', 'waiter', '4444', 1],
    ['emp_d_waiter2', 'Sadia Akter', 'waiter', '4455', 1]
  ]) {
    insertEmp.run(id, r1Id, name, role, pin, duty, now);
  }

  for (const [id, name, role, pin, duty] of [
    ['emp_e_owner', 'Arif Chowdhury', 'owner', '1111', 1],
    ['emp_e_counter', 'Maliha Islam', 'counter', '2222', 1],
    ['emp_e_kitchen', 'Chef Kenji', 'kitchen', '3333', 1],
    ['emp_e_waiter1', 'Hasan Ali', 'waiter', '4444', 1]
  ]) {
    insertEmp.run(id, r2Id, name, role, pin, duty, now);
  }

  const insertMenu = db.prepare(`
    INSERT INTO menu_items (id, restaurant_id, name, category, description, price, prep_time_mins, art_key, image_url, is_veg, is_spicy, is_popular, available, customizations_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const r1Menu = [
    [
      'menu_d_kacchi', 'Old Dhaka Mutton Kacchi', 'Mains',
      'Slow-dum aromatic basmati rice layered with marinated mutton, saffron & baby potatoes.',
      520, 22, 'biryani', 0, 1, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular', delta: 0 }, { name: 'Royal Platter', delta: 240 }],
        spices: ['Mild', 'Classic', 'Naga Kick'],
        addons: [{ name: 'Borhani Glass', price: 80 }, { name: 'Jali Kabab', price: 110 }, { name: 'Extra Egg', price: 40 }]
      })
    ],
    [
      'menu_d_chicken_roast', 'Shahi Chicken Roast & Polao', 'Mains',
      'Creamy caramelized onion & ghee-braised chicken quarter served over fragrant chinigura polao.',
      380, 18, 'roast', 0, 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular', delta: 0 }, { name: 'Double Roast', delta: 190 }],
        spices: ['Mild', 'Medium'],
        addons: [{ name: 'Aloo Bukhara Chutney', price: 50 }, { name: 'Shami Kabab', price: 95 }]
      })
    ],
    [
      'menu_d_fuchka', 'Crispy Tamarind Fuchka Platter', 'Starters',
      '8 golden semolina shells stuffed with spiced chickpeas, mashed potato & tangy mint-tamarind water.',
      160, 8, 'fuchka', 1, 1, 1, 1,
      JSON.stringify({
        sizes: [{ name: '8 Pieces', delta: 0 }, { name: '16 Pieces Share', delta: 140 }],
        spices: ['Sweet & Tangy', 'Medium', 'Bombay Chilli'],
        addons: [{ name: 'Extra Doi Topping', price: 45 }, { name: 'Extra Tamarind Shot', price: 25 }]
      })
    ],
    [
      'menu_d_beef_tehari', 'Smoky Beef Tehari', 'Mains',
      'Mustard-oil infused tender beef cubes cooked with small-grain aromatic rice & green chillies.',
      340, 16, 'tehari', 0, 1, 0, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular', delta: 0 }, { name: 'Large', delta: 130 }],
        spices: ['Medium', 'Extra Green Chilli'],
        addons: [{ name: 'Kachumber Salad', price: 40 }, { name: 'Borhani Glass', price: 80 }]
      })
    ],
    [
      'menu_d_paneer_tikka', 'Charred Paneer & Herb Skewers', 'Starters',
      'Cottage cheese marinated in hung yogurt, roasted cumin & bell peppers, grilled over charcoal.',
      290, 14, 'kebab', 1, 0, 0, 1,
      JSON.stringify({
        sizes: [{ name: '6 Cubes', delta: 0 }, { name: '10 Cubes', delta: 140 }],
        spices: ['Mild', 'Medium', 'Spicy'],
        addons: [{ name: 'Garlic Naan', price: 70 }, { name: 'Mint Chutney', price: 35 }]
      })
    ],
    [
      'menu_d_borhani', 'Spiced Mint Borhani', 'Drinks',
      'Chilled Dhaka-style yogurt cooler blended with fresh mint, roasted cumin & black salt.',
      95, 4, 'drink', 1, 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Glass (300ml)', delta: 0 }, { name: 'Pitcher (1L)', delta: 210 }],
        spices: ['Classic', 'Less Pepper'],
        addons: [{ name: 'Ice Cubes', price: 0 }]
      })
    ],
    [
      'menu_d_mango_lassi', 'Rajshahi Mango Lassi', 'Drinks',
      'Velvety Alphonso & Himsagar mango blended with thick sweet curd and pistachio dust.',
      140, 5, 'lassi', 1, 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular', delta: 0 }, { name: 'Jumbo', delta: 70 }],
        spices: ['Sweet'],
        addons: [{ name: 'Roasted Pistachios', price: 35 }]
      })
    ],
    [
      'menu_d_falooda', 'Royal Rose Falooda', 'Desserts',
      'Chilled rose-milk sundae with vermicelli, basil seeds, kulfi scoop, jelly & toasted nuts.',
      210, 7, 'dessert', 1, 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Single Bowl', delta: 0 }, { name: 'Couple Bowl', delta: 150 }],
        spices: ['Sweet'],
        addons: [{ name: 'Extra Kulfi Scoop', price: 65 }]
      })
    ]
  ];

  for (const m of r1Menu) {
    const imgFile = m[0] === 'menu_d_chicken_roast' ? 'kalabhuna_platter' : m[0] === 'menu_d_mango_lassi' ? 'mango_lassi' : m[6];
    insertMenu.run(m[0], r1Id, m[1], m[2], m[3], m[4], m[5], m[6], `/images/food/${imgFile}.jpg`, m[7], m[8], m[9], m[10], m[11], now);
  }

  const r2Menu = [
    [
      'menu_e_ramen', 'Smoked Chili Garlic Ramen', 'Mains',
      'Rich 12-hour broth, hand-pulled noodles, charred chicken, soft egg & crispy nori.',
      460, 16, 'ramen', 0, 1, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular Bowl', delta: 0 }, { name: 'Mega Bowl', delta: 160 }],
        spices: ['Mild', 'Spicy', 'Volcano'],
        addons: [{ name: 'Extra Ajitama Egg', price: 60 }, { name: 'Gyoza (3pcs)', price: 140 }]
      })
    ],
    [
      'menu_e_steak', 'Wood-Fired Peri Chicken Platter', 'Mains',
      'Flame-grilled half chicken glazed in smoky herb butter with mashed potato & grilled corn.',
      540, 20, 'grill', 0, 1, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Half Bird', delta: 0 }, { name: 'Full Bird Share', delta: 420 }],
        spices: ['Lemon Herb', 'Medium Peri', 'Extra Hot'],
        addons: [{ name: 'Garlic Bread', price: 90 }, { name: 'Mushroom Sauce', price: 75 }]
      })
    ],
    [
      'menu_e_dumplings', 'Pan-Seared Chili Oil Dumplings', 'Starters',
      '6 crispy-bottom chicken & scallion dumplings drizzled with house Sichuan sesame oil.',
      260, 10, 'dumpling', 0, 1, 1, 1,
      JSON.stringify({
        sizes: [{ name: '6 Pieces', delta: 0 }, { name: '12 Pieces', delta: 220 }],
        spices: ['Mild Soy', 'Chili Crisp'],
        addons: [{ name: 'Extra Chili Oil', price: 30 }]
      })
    ],
    [
      'menu_e_yuzu', 'Sparkling Yuzu Lychee Fizz', 'Drinks',
      'Refreshing citrus yuzu soda shaken with crushed lychee & rosemary sprig.',
      150, 4, 'drink', 1, 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Tall Glass', delta: 0 }],
        spices: ['Chilled'],
        addons: [{ name: 'Popping Boba', price: 45 }]
      })
    ],
    [
      'menu_e_matcha', 'Matcha Lava Tart', 'Desserts',
      'Warm dark chocolate shell with molten Uji matcha center and vanilla bean ice cream.',
      240, 10, 'dessert', 1, 0, 0, 1,
      JSON.stringify({
        sizes: [{ name: 'Single', delta: 0 }],
        spices: ['Sweet'],
        addons: [{ name: 'Extra Vanilla Scoop', price: 70 }]
      })
    ]
  ];

  for (const m of r2Menu) {
    const imgKey = m[0] === 'menu_e_yuzu' ? 'yuzu' : m[0] === 'menu_e_matcha' ? 'matcha' : m[6];
    insertMenu.run(m[0], r2Id, m[1], m[2], m[3], m[4], m[5], m[6], `/images/food/${imgKey}.jpg`, m[7], m[8], m[9], m[10], m[11], now);
  }

  const tMinus12 = new Date(Date.now() - 12 * 60000).toISOString();
  const tMinus5 = new Date(Date.now() - 5 * 60000).toISOString();
  const tMinus2 = new Date(Date.now() - 2 * 60000).toISOString();

  const insertOrder = db.prepare(`
    INSERT INTO orders (id, restaurant_id, table_id, table_number, customer_name, status, rejection_reason, subtotal, notes, billed_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, NULL, ?, ?)
  `);
  const insertOrderItem = db.prepare(`
    INSERT INTO order_items (id, order_id, menu_item_id, item_name, unit_price, quantity, selected_size, selected_spice, addons_json, addon_total, line_total, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertOrder.run('ord_demo_1', r1Id, 'tbl_d_1', 1, 'Arnob & Friends', 'preparing', 1120, 'Serve Borhani chilled first please', tMinus12, tMinus5);
  insertOrderItem.run(randomUUID(), 'ord_demo_1', 'menu_d_kacchi', 'Old Dhaka Mutton Kacchi', 520, 2, 'Regular', 'Classic', JSON.stringify([{ name: 'Borhani Glass', price: 80 }]), 80, 1120, '');

  insertOrder.run('ord_demo_2', r1Id, 'tbl_d_3', 3, 'Nusrat Family', 'pending_approval', 540, 'Less spicy for kids', tMinus2, tMinus2);
  insertOrderItem.run(randomUUID(), 'ord_demo_2', 'menu_d_chicken_roast', 'Shahi Chicken Roast & Polao', 380, 1, 'Regular', 'Mild', '[]', 0, 380, '');
  insertOrderItem.run(randomUUID(), 'ord_demo_2', 'menu_d_fuchka', 'Crispy Tamarind Fuchka Platter', 160, 1, '8 Pieces', 'Sweet & Tangy', '[]', 0, 160, '');

  db.prepare(`
    INSERT INTO waiter_requests (id, restaurant_id, table_id, table_number, request_type, message, status, assigned_employee_id, assigned_employee_name, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?)
  `).run('wreq_demo_1', r1Id, 'tbl_d_3', 3, 'water', '2 bottles of mineral water & 1 baby chair', 'pending', tMinus2, tMinus2);

  const insertScore = db.prepare(`
    INSERT INTO game_scores (id, restaurant_id, table_id, table_number, player_name, game_type, score, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertScore.run(randomUUID(), r1Id, 'tbl_d_1', 1, 'Arnob Squad', 'trivia', 850, '8/10 correct', tMinus5);
  insertScore.run(randomUUID(), r1Id, 'tbl_d_3', 3, 'Team Nusrat', 'memory', 620, '14 moves', tMinus2);

  ensureShahiBanglaMenu(db);
}
