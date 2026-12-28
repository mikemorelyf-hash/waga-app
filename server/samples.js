// Store listings: new iPhones and Galaxy S phones at Addis Ababa prices, plus headphones & earbuds.
// They belong to one "Waga Sample Store" shop, carry a "Sample" badge, have no seller contact,
// and are added/removed with one button in the admin console.
const db = require('./db');
const { makeImage } = require('./illustrations');

const SAMPLE_SHOP = 'Waga Sample Store';

// Phone colours for the drawings: [body, camera lenses, background]
const C = {
  purple: ['#b9a7d6', '#8f7fb0', '#efeaf7'],
  midnight: ['#2b2f3a', '#1b1e25', '#e6e8ee'],
  starlight: ['#f1ece4', '#d9d2c6', '#f3f1ec'],
  midnightGreen: ['#3d4f45', '#2b3a32', '#e6ede8'],
  mint: ['#c9e8d4', '#a9cdb6', '#e9f5ee'],
  alpineGreen: ['#4b6152', '#354539', '#e6ede8'],
  red: ['#d8283a', '#a91d2b', '#fbe8ea'],
  blue: ['#3d8fe0', '#2b6eb5', '#e6f0fb'],
  pacificBlue: ['#2f4f6d', '#213a52', '#e4ebf2'],
  deepPurple: ['#5e4f73', '#463a57', '#ece8f2'],
  silver: ['#e3e4e6', '#c8cacd', '#f2f3f4'],
  spaceGray: ['#4a4c50', '#333539', '#ebebec'],
  gold: ['#ead9bd', '#d2bf9f', '#f7f1e6'],
  naturalTitanium: ['#b7b1a6', '#8f897f', '#f0eeea'],
  desertTitanium: ['#c8b29a', '#a8927b', '#f4eee7'],
  blackTitanium: ['#3a3a3c', '#262628', '#e9e9ea'],
  blueTitanium: ['#3e4a5c', '#2c3646', '#e7eaef'],
  cosmicOrange: ['#e07a2e', '#b65e1f', '#fcefe4'],
  graphite: ['#54565a', '#3c3e42', '#ececed'],
  burgundy: ['#6e1f2f', '#4f1622', '#f5e6e9'],
  glacier: ['#dbe7ee', '#b4c6d1', '#f0f5f8'],
  deepBlue: ['#2a3d5e', '#1d2c46', '#e6ebf3'],
  cloudWhite: ['#f3f2ee', '#d8d6cf', '#eceee9'],
  sage: ['#b8c7a9', '#98a889', '#eef2ea'],
  pink: ['#f3d4dc', '#ddb3bf', '#fbeff2'],
  // Samsung colours
  phantomBlack: ['#25272b', '#15171a', '#e7e8ea'],
  white: ['#f4f4f2', '#d9dad7', '#eef0ee'],
  prism: ['#dfe6ee', '#b8c3cf', '#eef2f6'],
  coralBlue: ['#5a8fd8', '#3e6fb5', '#e7f0fb'],
  orchidGray: ['#a7a4b3', '#85828f', '#efeef3'],
  peach: ['#f2c9b5', '#d9a98f', '#fbefe8'],
  awesomeBlue: ['#a9c8e0', '#86a9c4', '#eaf3fa'],
  lavender: ['#c9c0e6', '#a69cc8', '#f1eef9'],
  darkBlue: ['#2c3e66', '#1d2b4a', '#e5e9f2'],
  mintGreen: ['#cfe8dc', '#abcabb', '#eef7f2'],
  gray: ['#6b6f76', '#4e5258', '#ececed'],
  titaniumSilver: ['#c8c9cb', '#a4a6a9', '#f0f1f2'],
  cobaltViolet: ['#5b4a8a', '#43366a', '#ece9f5'],
  icyBlue: ['#c9dcec', '#a5bfd6', '#eef4fa'],
  // Audio colours: [body, cushion, background]
  hpBlack: ['#2a2c30', '#45484e', '#ececed'],
  hpNavy: ['#2c3a5c', '#3f4f77', '#e6eaf2'],
  hpBlue: ['#3a5fb0', '#29467f', '#e7eefa'],
  hpLunar: ['#5b6575', '#7a8394', '#ebedf1'],
  hpSilver: ['#c9ccd1', '#9ea3aa', '#f1f2f4'],
  hpWhite: ['#ecebe6', '#c9c6bd', '#f4f3ef'],
  hpMint: ['#a9d6c9', '#7fb7a7', '#ecf6f2'],
  hpPurple: ['#5d5a9c', '#45427a', '#ecebf6'],
  budWhite: ['#f2f2ef', '#f2f2ef', '#eef0ee'],
  budBlack: ['#2f3136', '#2f3136', '#e9e9ea'],
  budSilver: ['#c5c8cd', '#c5c8cd', '#eff0f2'],
};

// Phones: new iPhones (12 and up) and Galaxy S (S23 FE and up). Price = the lowest new price found on
// Facebook Marketplace in Addis Ababa (6 Dec 2026) + 3,000 birr. Only the phone's own details are kept (no seller info).
// [title, price (ETB), condition, colour, details, type]
const IPHONES = [
  ['iPhone 18 Pro Max 256GB Burgundy', 273000, 'new', 'burgundy', 'Brand new, not activated · eSIM'],
  ['iPhone 18 Pro Max 256GB Black', 293000, 'new', 'blackTitanium', 'Brand new · eSIM'],
  ['iPhone 18 Pro Max 256GB Burgundy', 293000, 'new', 'burgundy', 'Brand new · battery 100%'],
  ['iPhone 18 Pro Max 256GB Glacier', 293000, 'new', 'glacier', 'Brand new, never used · eSIM · US version'],
  ['iPhone 18 Pro Max 256GB', 293000, 'new', 'silver', 'Battery 100%, 0 charge cycles · eSIM · US version'],
  ['iPhone 18 Pro Max 256GB Burgundy', 298000, 'new', 'burgundy', 'Brand new · eSIM'],
  ['iPhone 18 Pro 256GB', 258000, 'new', 'silver', 'Brand new, not activated · eSIM · US version'],
  ['iPhone 18 Pro 256GB', 273000, 'new', 'blackTitanium', 'Brand new'],
  ['iPhone 18 Pro 256GB eSIM', 273000, 'new', 'burgundy', 'New, sealed in the box · eSIM'],
  ['iPhone 18 Pro 256GB Glacier', 275000, 'new', 'glacier', 'Brand new, sealed in the box · eSIM · US version'],
  ['iPhone 17 Pro Max', 213000, 'new', 'cosmicOrange'],
  ['iPhone 17 Pro 256GB', 201000, 'new', 'deepBlue', 'Battery 100% · eSIM'],
  ['iPhone Air 256GB White', 183000, 'new', 'cloudWhite', 'New · battery 100% · US version'],
  ['iPhone 17 256GB', 173000, 'new', 'lavender', 'Brand new · 8GB RAM · eSIM'],
  ['iPhone 17 256GB', 178000, 'new', 'sage', 'Brand new'],
  ['iPhone 16 Pro 128GB Desert Titanium', 148000, 'new', 'desertTitanium', 'New · battery 100%'],
  ['iPhone 16 128GB Black', 85000, 'new', 'midnight', 'Brand new'],
  ['iPhone 16e 128GB', 73000, 'new', 'cloudWhite', 'Battery 100% · water resistant · SIM + eSIM'],
  ['iPhone 15 Pro Max 256GB', 128000, 'new', 'naturalTitanium', 'Battery 100% · SIM + eSIM'],
  ['iPhone 15 128GB', 99000, 'new', 'pink', 'Battery 100%, 0 charge cycles'],
  ['iPhone 14', 68000, 'new', 'midnight', 'Battery 100%'],
  ['iPhone 14 128GB', 68000, 'new', 'purple', 'New · battery 100%'],
  ['iPhone 14 128GB', 73000, 'new', 'blue', 'Battery 100%'],
  ['iPhone 13 mini 128GB', 58000, 'new', 'pink', 'Unused · battery 100%'],
  ['iPhone 13 Pro', 53000, 'new', 'gold'],
  ['iPhone 13', 57500, 'new', 'starlight'],
  ['iPhone 12 Pro Max', 68000, 'new', 'pacificBlue', 'Battery 100%'],
  ['iPhone 12 Pro', 53000, 'new', 'graphite'],
];

const SAMSUNG = [
  ['Samsung Galaxy S26 Ultra 256GB', 162000, 'new', 'phantomBlack', 'Brand new · 12GB RAM · dual SIM'],
  ['Samsung Galaxy S26 Ultra 256GB', 178000, 'new', 'titaniumSilver', 'Brand new, sealed in the box · 12GB RAM'],
  ['Samsung Galaxy S26 Ultra 256GB', 180500, 'new', 'cobaltViolet', 'Brand new, sealed in the box · 12GB RAM · dual SIM'],
  ['Samsung Galaxy S26 256GB', 133000, 'new', 'icyBlue', 'New, sealed in the box · battery 100% · 1 SIM'],
  ['Samsung Galaxy S26 256GB', 138000, 'new', 'phantomBlack', 'Brand new · 12GB RAM · dual SIM'],
  ['Samsung Galaxy S26', 142999, 'new', 'white', 'New, sealed in the box · Europe version'],
  ['Samsung Galaxy S25 Ultra 512GB', 147999, 'new', 'titaniumSilver', 'Brand new · 12GB RAM · dual SIM · US version'],
  ['Samsung Galaxy S25 Ultra 256GB', 153000, 'new', 'phantomBlack', 'New · 12GB RAM · dual SIM'],
  ['Samsung Galaxy S25 Ultra 256GB', 155000, 'new', 'gray', 'Brand new · 12GB RAM · factory unlocked · US version · SIM + eSIM'],
  ['Samsung Galaxy S25 Ultra 256GB', 156000, 'new', 'icyBlue', 'Brand new · 12GB RAM'],
  ['Samsung Galaxy S25+ 512GB', 103000, 'new', 'darkBlue', '12GB RAM · 1 SIM + eSIM'],
  ['Samsung Galaxy S25 128GB', 88000, 'new', 'mintGreen', '12GB RAM · 1 SIM + eSIM'],
  ['Samsung Galaxy S25 FE 128GB Navy', 73000, 'new', 'darkBlue', 'Brand new'],
  ['Samsung Galaxy S25 FE 256GB Icy Blue', 98000, 'new', 'icyBlue', 'New, sealed in the box · US version · dual SIM + eSIM'],
  ['Samsung Galaxy S24 Ultra 256GB', 112999, 'new', 'gray', '12GB RAM'],
  ['Samsung Galaxy S24+ 256GB', 81500, 'new', 'orchidGray', 'Brand new · 12GB RAM'],
  ['Samsung Galaxy S24+ 256GB', 82000, 'new', 'cobaltViolet', 'Brand new · 12GB RAM · dual SIM · Cobalt Violet or Marble Grey'],
  ['Samsung Galaxy S24 256GB', 81500, 'new', 'awesomeBlue', '8GB RAM'],
  ['Samsung Galaxy S23 Ultra 256GB', 85000, 'new', 'phantomBlack', 'Brand new · 8GB RAM · dual SIM'],
  ['Samsung Galaxy S23 Ultra 256GB', 93000, 'new', 'lavender', 'Brand new · 8GB RAM · 1 SIM + eSIM'],
  ['Samsung Galaxy S23 128GB', 61000, 'new', 'mintGreen', 'New · 8GB RAM · dual SIM'],
  ['Samsung Galaxy S23 FE 256GB', 59000, 'new', 'purple', '8GB RAM · SIM + eSIM'],
  // Added 7 Dec 2026: the store owner's price (70,000) + 3,000, like the others
  ['Samsung Galaxy A56 256GB', 73000, 'new', 'gray', '12GB RAM · dual SIM'],
];

// Headphones & earbuds (Phones → Accessories): [title, price, condition, colour, extra, type, drawing, brand]
const A = (title, price, colour, art, brand, extra = '', condition = 'new') =>
  [title, price, condition, colour, extra, 'Accessories', art, brand];
const AUDIO = [
  A('Bose QC Ultra headphones', 23000, 'hpLunar', 'headphones', 'Bose'),
  A('Beats Studio Pro wireless headphones', 5500, 'hpBlack', 'headphones', 'Beats'),
  A('Soundcore headphones', 6500, 'hpNavy', 'headphones', 'Soundcore'),
  A('Sony WH-CH520 wireless headphones', 13000, 'hpBlack', 'headphones', 'Sony'),
  A('JBL Live Beam 3 earbuds (original)', 16000, 'budBlack', 'buds', 'JBL'),
  A('JBL headphones', 3300, 'hpWhite', 'headphones', 'JBL', 'Adaptive noise cancelling'),
  A('JBL Tune 670NC wireless headphones', 2999, 'hpBlack', 'headphones', 'JBL', 'Noise cancelling'),
  A('JBL earbuds', 4000, 'budSilver', 'buds', 'JBL'),
  A('JBL headphones', 3500, 'hpBlue', 'headphones', 'JBL', 'With carry case'),
  A('Bose QC 75 wireless headphones', 5200, 'hpBlack', 'headphones', 'Bose'),
  A('P9 wireless Bluetooth headphones', 1500, 'hpSilver', 'headphones', ''),
  A('Sony MDR-1A headphones', 7500, 'hpSilver', 'headphones', 'Sony'),
  A('Super HD wireless headphones', 3000, 'hpMint', 'headphones', ''),
  A('Turtle Beach gaming headphones (wired)', 950, 'hpBlack', 'headphones', 'Turtle Beach'),
  A('Bose headphones (used)', 13000, 'hpBlack', 'headphones', 'Bose', '', 'used'),
  A('JBL Pure Bass wireless headphones', 3000, 'hpBlack', 'headphones', 'JBL'),
  A('JBL Live Beam 3 earbuds (sealed)', 5199, 'budSilver', 'buds', 'JBL', 'New in sealed box'),
  A('EarPods Pro 5s', 950, 'budWhite', 'buds', ''),
  A('Soundcore earbuds', 4320, 'budBlack', 'buds', 'Soundcore', 'Noise cancelling'),
  A('AirPods Max', 1000, 'hpBlack', 'headphones', ''),
  A('Ambie Bluetooth earphones', 1999, 'budBlack', 'buds', 'Ambie'),
  A('P47 wireless headset', 1950, 'hpWhite', 'headphones', ''),
  A('Calus M03 Max earbuds', 2800, 'budBlack', 'buds', 'Calus'),
  A('Sony WH-ULT900N headphones', 4495, 'hpBlack', 'headphones', 'Sony'),
  A('Logitech H111 wired headset', 3500, 'hpBlack', 'headphones', 'Logitech', 'With microphone'),
  A('JBL Tour One M3 headphones', 6000, 'hpBlue', 'headphones', 'JBL'),
  A('Beats Solo 3 headphones (original, used)', 10500, 'hpNavy', 'headphones', 'Beats', '', 'used'),
  A('Bose QC35 II headphones (original)', 11500, 'hpSilver', 'headphones', 'Bose'),
  A('JBL headphones', 2800, 'hpPurple', 'headphones', 'JBL'),
];

// Everything, with brand and drawing style
const ITEMS = [
  ...IPHONES.map((it) => ({ it, group: 'iphone', brand: 'Apple', art: 'phoneBack' })),
  ...SAMSUNG.map((it) => ({ it, group: 'samsung', brand: 'Samsung', art: 'galaxyBack' })),
  ...AUDIO.map((it) => ({ it, group: 'audio', brand: it[7], art: it[6] })),
];
const key = (title, price) => `${title}|${price}`;

// Older versions put this note in every sample description; it is removed on start-up.
const OLD_NOTES = [
  'Sample listing: shows a typical Addis Ababa price for this phone. It is not for sale on Waga.',
  'Sample listing: shows a typical Addis Ababa price for this item. It is not for sale on Waga.',
];

async function removeOldNotes() {
  for (const note of OLD_NOTES) {
    await db.run(`
      UPDATE products SET description = btrim(replace(description, $1, ''), E' \n')
      WHERE position($1 in description) > 0 AND shop_id IN (SELECT id FROM shops WHERE is_sample)
    `, [note]);
  }
}

async function sampleShop() {
  return db.one('SELECT id FROM shops WHERE is_sample LIMIT 1');
}

async function countSamples() {
  const shop = await sampleShop();
  if (!shop) return 0;
  return (await db.one('SELECT COUNT(*) AS n FROM products WHERE shop_id = $1', [shop.id])).n;
}

async function existingKeys(shopId) {
  const rows = await db.all('SELECT title, price FROM products WHERE shop_id = $1', [shopId]);
  return new Set(rows.map((r) => key(r.title, r.price)));
}

// Sample items still to add. A brand group is offered only while none of its items are in
// the store: once you've added a group and deleted some of it, those deletions stick.
async function pendingItems(shopId) {
  if (!shopId) return ITEMS;
  const have = await existingKeys(shopId);
  const started = new Set(ITEMS.filter(({ it }) => have.has(key(it[0], it[1]))).map(({ group }) => group));
  return ITEMS.filter(({ group }) => !started.has(group));
}

async function missingSamples() {
  const shop = await sampleShop();
  return (await pendingItems(shop && shop.id)).length;
}

// Puts items in the store with a drawing for each. Inserted in reverse so the first item in
// each list ends up newest.
async function insertItems(shopId, todo) {
  for (const [i, { it, brand, art }] of [...todo].reverse().entries()) {
    const [title, price, condition, colour, extra, sub] = it;
    const [body, lens, bg] = C[colour];
    const image = await makeImage(bg, art, body, lens);
    await db.run(`
      INSERT INTO products (shop_id, title, price, category, subcategory, condition, brand, description, images, created_at)
      VALUES ($1, $2, $3, 'phones', $4, $5, $6, $7, $8, now() - $9::interval)
    `, [shopId, title, price, sub || 'Smartphones', condition, brand,
      extra ? `${extra}.` : '', JSON.stringify([image]), `${todo.length - i} minutes`]);
  }
}

// Adds the sample groups not started yet. Safe to press again.
async function addSamples() {
  let shop = await sampleShop();
  if (!shop) {
    shop = await db.one(`
      INSERT INTO shops (claim_code, name, description, phone, telegram, city, status, is_sample)
      VALUES ($1, $2, $3, '', '', 'Addis Ababa', 'active', true) RETURNING id
    `, [await db.newClaimCode(), SAMPLE_SHOP,
      'Sample listings showing typical phone prices in Addis Ababa. Real shops on Waga sell their own items.']);
  }
  const todo = await pendingItems(shop.id);
  await insertItems(shop.id, todo);
  return { added: todo.length, already: todo.length === 0 };
}

// One-time switch to the new phone list (6 Dec 2026). The old phones are hidden, not deleted:
// buyers no longer see them, and they can still be looked at or deleted in the admin console.
// Headphones & earbuds stay as they are. Runs once (remembered in done_steps); if it is cut off
// half-way it picks up where it stopped on the next start.
const PHONE_SWITCH = 'new-phones-2026-12-06';
async function switchPhones() {
  if (await db.one('SELECT 1 FROM done_steps WHERE name = $1', [PHONE_SWITCH])) return;
  const shop = await sampleShop();
  if (shop) {
    const phones = ITEMS.filter(({ group }) => group !== 'audio');
    const newKeys = phones.map(({ it }) => key(it[0], it[1]));
    const hidden = await db.run(`
      UPDATE products SET status = 'hidden'
      WHERE shop_id = $1 AND category = 'phones' AND subcategory = 'Smartphones' AND status <> 'hidden'
        AND NOT (title || '|' || price = ANY($2::text[]))
    `, [shop.id, newKeys]);
    // New phones already in (from a start that was cut off) are not added twice
    const left = {};
    for (const r of await db.all(`SELECT title, price FROM products WHERE shop_id = $1 AND status <> 'hidden'`, [shop.id])) {
      const k = key(r.title, r.price);
      left[k] = (left[k] || 0) + 1;
    }
    const todo = phones.filter(({ it }) => {
      const k = key(it[0], it[1]);
      if (left[k] > 0) { left[k] -= 1; return false; }
      return true;
    });
    await insertItems(shop.id, todo);
    console.log(`New phone list: ${hidden} old phones hidden, ${todo.length} new phones added`);
  }
  await db.run('INSERT INTO done_steps (name) VALUES ($1) ON CONFLICT DO NOTHING', [PHONE_SWITCH]);
  // The lists above already include the +3,000 below, so it must not be added again
  await db.run('INSERT INTO done_steps (name) VALUES ($1) ON CONFLICT DO NOTHING', [PRICE_STEP]);
}

// One-time (6 Dec 2026): every phone in Waga Store costs 3,000 birr more. Only for stores that got
// the new phone list before this change; items already hidden are left alone.
const PRICE_STEP = 'phone-prices-plus-3000-2026-12-06';
async function raisePhonePrices() {
  if (await db.one('SELECT 1 FROM done_steps WHERE name = $1', [PRICE_STEP])) return;
  const shop = await sampleShop();
  if (shop) {
    const n = await db.run(`
      UPDATE products SET price = price + 3000
      WHERE shop_id = $1 AND category = 'phones' AND subcategory = 'Smartphones' AND status <> 'hidden'
    `, [shop.id]);
    console.log(`Phone prices: ${n} phones now cost 3,000 birr more`);
  }
  await db.run('INSERT INTO done_steps (name) VALUES ($1) ON CONFLICT DO NOTHING', [PRICE_STEP]);
}

// Phones added to the list after the switch above. Each is put in the store once (remembered in
// done_steps), and not if it's already there. Add a line here for the next one.
const LATER_PHONES = [
  { step: 'add-galaxy-a56-2026-12-07', title: 'Samsung Galaxy A56 256GB' },
];
async function addLaterPhones() {
  for (const { step, title } of LATER_PHONES) {
    if (await db.one('SELECT 1 FROM done_steps WHERE name = $1', [step])) continue;
    const shop = await sampleShop();
    if (shop) {
      const have = await existingKeys(shop.id);
      const todo = ITEMS.filter(({ it }) => it[0] === title && !have.has(key(it[0], it[1])));
      await insertItems(shop.id, todo);
      console.log(`Later phones: ${title} ${todo.length ? 'added' : 'already in the store'}`);
    }
    await db.run('INSERT INTO done_steps (name) VALUES ($1) ON CONFLICT DO NOTHING', [step]);
  }
}

// One-time price changes for single phones. Each runs once (remembered in done_steps) and only
// touches the phone while it still has the old price, so a price set in admin is left alone.
const PRICE_CHANGES = [
  { step: 'galaxy-a56-73000-2026-12-07', title: 'Samsung Galaxy A56 256GB', from: 70000, to: 73000 },
];
async function changePhonePrices() {
  for (const { step, title, from, to } of PRICE_CHANGES) {
    if (await db.one('SELECT 1 FROM done_steps WHERE name = $1', [step])) continue;
    const shop = await sampleShop();
    if (shop) {
      const n = await db.run('UPDATE products SET price = $3 WHERE shop_id = $1 AND title = $2 AND price = $4',
        [shop.id, title, to, from]);
      console.log(`Price change: ${title} ${from} → ${to} (${n} changed)`);
    }
    await db.run('INSERT INTO done_steps (name) VALUES ($1) ON CONFLICT DO NOTHING', [step]);
  }
}

async function removeSamples() {
  const shop = await sampleShop();
  if (!shop) return { removed: 0 };
  const n = await countSamples();
  await db.run('DELETE FROM shops WHERE id = $1', [shop.id]); // items go with it
  return { removed: n };
}

module.exports = { addSamples, removeSamples, countSamples, missingSamples, removeOldNotes, switchPhones, raisePhonePrices, addLaterPhones, changePhonePrices };
