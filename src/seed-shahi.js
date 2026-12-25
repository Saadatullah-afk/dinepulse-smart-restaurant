export function ensureShahiBanglaMenu(db) {
  const rest = db.prepare(`SELECT id FROM restaurants WHERE id = 'rest_dawat'`).get();
  if (!rest) return;

  const now = new Date().toISOString();
  const insertIgnore = db.prepare(`
    INSERT INTO menu_items (id, restaurant_id, name, category, description, price, prep_time_mins, art_key, image_url, is_veg, is_spicy, is_popular, available, customizations_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);

  const shahiBanglaItems = [
    [
      'menu_sb_beef_khichuri',
      'Shahi Makha Makha Beef Khichuri',
      'Mains',
      'Signature Uttara-style rich, slow-cooked creamy khichuri simmered with tender spiced beef & desi ghee.',
      320, 18, 'khichuri', '/images/food/khichuri.jpg', 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular (1:1)', delta: 0 }, { name: 'Jumbo Bowl', delta: 140 }],
        spices: ['Medium', 'Spicy', 'Extra Green Chilli'],
        addons: [{ name: 'Fried Egg', price: 35 }, { name: 'Alu Bhorta', price: 40 }, { name: 'Mango Achar', price: 25 }]
      })
    ],
    [
      'menu_sb_egg_khichuri',
      'Special Bhuna Khichuri & Egg',
      'Mains',
      'Aromatic moong-dal bhuna khichuri served hot with spiced masala omelette, pickle & salad.',
      210, 14, 'khichuri', '/images/food/bhuna_khichuri.jpg', 0, 0, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular', delta: 0 }, { name: 'Large', delta: 80 }],
        spices: ['Mild', 'Medium'],
        addons: [{ name: 'Extra Fried Egg', price: 35 }, { name: 'Begun Bhaji', price: 45 }]
      })
    ],
    [
      'menu_sb_kala_bhuna',
      'Mezbani Beef Kala Bhuna',
      'Mains',
      'Chattogram & Dhaka favorite slow-caramelized dark beef roast cooked with roasted whole spices & mustard oil.',
      420, 20, 'kalabhuna', '/images/food/kalabhuna.jpg', 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: '1:1 Bowl', delta: 0 }, { name: 'Sharing (1:2)', delta: 360 }],
        spices: ['Classic', 'Extra Spicy'],
        addons: [{ name: 'Plain Chinigura Rice', price: 60 }, { name: 'Mezbani Dal', price: 130 }]
      })
    ],
    [
      'menu_sb_duck_bhuna',
      'Deshi Duck Bhuna (Hash Bhuna)',
      'Mains',
      'Traditional slow-braised deshi duck curry infused with ginger, garlic, cardamom & whole red chillies.',
      400, 22, 'duck', '/images/food/duck.jpg', 0, 1, 0,
      JSON.stringify({
        sizes: [{ name: 'Regular Bowl', delta: 0 }, { name: 'Full Portion', delta: 350 }],
        spices: ['Medium', 'Spicy'],
        addons: [{ name: 'Plain Chinigura Rice', price: 60 }, { name: 'Chita Ruti (2 pcs)', price: 70 }]
      })
    ],
    [
      'menu_sb_morog_polao',
      'Shahi Morog Polao',
      'Mains',
      'Fragrant chinigura polao layered with ghee-roasted whole leg chicken, saffron & beresta.',
      350, 18, 'roast', '/images/food/roast.jpg', 0, 0, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular', delta: 0 }, { name: 'Double Chicken', delta: 170 }],
        spices: ['Mild', 'Classic'],
        addons: [{ name: 'Borhani Glass', price: 80 }, { name: 'Boiled Egg', price: 30 }]
      })
    ],
    [
      'menu_sb_dal_khashi',
      'Mutton Dal Khashi',
      'Mains',
      'Tender bone-in mutton simmered in thick spiced chana & masoor dal gravy.',
      400, 20, 'duck', '/images/food/dal_khashi.jpg', 0, 1, 0,
      JSON.stringify({
        sizes: [{ name: 'Regular', delta: 0 }, { name: 'Large', delta: 220 }],
        spices: ['Medium', 'Spicy'],
        addons: [{ name: 'Plain Chinigura Rice', price: 60 }, { name: 'Tandoori Roti', price: 35 }]
      })
    ],
    [
      'menu_sb_kalabhuna_combo',
      'Beef Kala Bhuna & Rice Platter',
      'Platters',
      'Complete Dhaka lunch/dinner set: Beef Kala Bhuna, Steamed Chinigura Rice, Mezbani Dal, Salad & Water.',
      460, 18, 'plate', '/images/food/dal.jpg', 0, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Single Platter', delta: 0 }, { name: 'Extra Beef Platter', delta: 180 }],
        spices: ['Classic', 'Spicy'],
        addons: [{ name: 'Alu Bhorta', price: 40 }, { name: 'Shahi Badam Firni', price: 85 }]
      })
    ],
    [
      'menu_sb_bhorta_platter',
      'Shahi Bangla Bhorta-Bhaji Platter',
      'Platters',
      'Homestyle Bangladeshi platter with Steamed Rice, Alu Bhorta, Tomato Bhorta, Begun Bhaji & Thick Dal.',
      240, 12, 'bhorta', '/images/food/bhorta_platter.jpg', 1, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Regular Platter', delta: 0 }, { name: 'With Egg Curry', delta: 70 }],
        spices: ['Medium', 'Extra Naga Chilli'],
        addons: [{ name: 'Shutki Bhorta', price: 55 }, { name: 'Extra Rice', price: 50 }]
      })
    ],
    [
      'menu_sb_plain_rice',
      'Plain Chinigura Steamed Rice',
      'Sides & Bhorta',
      'Fluffy steamed Bangladeshi chinigura rice — pairs with Kala Bhuna, Dal & Bhortas.',
      60, 6, 'rice', '/images/food/rice.jpg', 1, 0, 0,
      JSON.stringify({
        sizes: [{ name: '1 Plate', delta: 0 }, { name: '2 Plates', delta: 55 }],
        spices: ['Plain'],
        addons: [{ name: 'Desi Ghee Drizzle', price: 30 }]
      })
    ],
    [
      'menu_sb_mezbani_dal',
      'Authentic Mezbani Dal',
      'Sides & Bhorta',
      'Rich chana-dal cooked with aromatic mezbani masala, fried garlic & dried red chillies.',
      130, 8, 'bhorta', '/images/food/dal.jpg', 1, 1, 0,
      JSON.stringify({
        sizes: [{ name: 'Bowl', delta: 0 }],
        spices: ['Medium', 'Spicy'],
        addons: [{ name: 'Plain Chinigura Rice', price: 60 }]
      })
    ],
    [
      'menu_sb_alu_bhorta',
      'Traditional Alu & Tomato Bhorta Duo',
      'Sides & Bhorta',
      'Hand-mashed potato & charred tomato bhorta mixed with raw mustard oil, onion & roasted dry chilli.',
      50, 6, 'bhorta', '/images/food/bhorta.jpg', 1, 1, 1,
      JSON.stringify({
        sizes: [{ name: 'Duo Serving', delta: 0 }],
        spices: ['Medium', 'Fiery Dry Chilli'],
        addons: [{ name: 'Extra Mustard Oil', price: 15 }]
      })
    ],
    [
      'menu_sb_veg_bhaji',
      'Mixed Seasonal Vegetable Bhaji',
      'Sides & Bhorta',
      'Crisp homestyle stir-fried seasonal vegetables tempered with panch phoron & green chillies.',
      60, 8, 'bhorta', '/images/food/bhaji.jpg', 1, 0, 0,
      JSON.stringify({
        sizes: [{ name: 'Regular Bowl', delta: 0 }],
        spices: ['Mild'],
        addons: []
      })
    ],
    [
      'menu_sb_firni',
      'Shahi Badam Firni',
      'Desserts',
      'Slow-simmered milk & crushed aromatic rice pudding topped with pistachios, almonds & raisins.',
      85, 5, 'firni', '/images/food/firni.jpg', 1, 0, 1,
      JSON.stringify({
        sizes: [{ name: 'Matka Cup', delta: 0 }, { name: 'Double Cup', delta: 75 }],
        spices: ['Sweet'],
        addons: [{ name: 'Extra Pistachios', price: 30 }]
      })
    ],
    [
      'menu_sb_sweet_lassi',
      'Shahi Sweet Doi Lassi',
      'Drinks',
      'Creamy churned Bogra-style sweet curd lassi served chilled with cardamom mist.',
      140, 4, 'lassi', '/images/food/lassi.jpg', 1, 0, 0,
      JSON.stringify({
        sizes: [{ name: 'Glass', delta: 0 }, { name: 'Jumbo', delta: 60 }],
        spices: ['Sweet'],
        addons: [{ name: 'Malai Topping', price: 35 }]
      })
    ]
  ];

  for (const item of shahiBanglaItems) {
    insertIgnore.run(
      item[0], rest.id, item[1], item[2], item[3],
      item[4], item[5], item[6], item[7],
      item[8], item[9], item[10], item[11], now
    );
  }
}
