// Fills the database with demo shops and items so you can see how Waga looks.
//   npm run seed           → adds demo data (only if there are no shops yet)
//   npm run seed -- --reset → deletes ALL data first, then adds demo data (never on the live server!)
// Demo photos are simple illustrations; real shops upload real photos.
const crypto = require('crypto');
const db = require('./db');
const storage = require('./storage');

const { makeImage } = require('./illustrations');

// ── Demo data ────────────────────────────────────────────────
const shops = [
  { owner: 9001, first: 'Hana', user: 'hana_style', name: 'Bole Fashion House', city: 'Addis Ababa', phone: '0911 223 344', status: 'active',
    description: 'Modern clothing for men and women. Located at Bole Medhanialem, next to Edna Mall.' },
  { owner: 9002, first: 'Dawit', user: 'dawit_phones', name: 'Dawit Mobile', city: 'Addis Ababa', phone: '0922 334 455', status: 'active',
    description: 'Original smartphones with warranty. New and clean used phones. Piassa, Arada building 2nd floor.' },
  { owner: 9003, first: 'Selam', user: 'selam_kemis', name: 'Selam Habesha Kemis', city: 'Bahir Dar', phone: '0933 445 566', status: 'active',
    description: 'Handmade Habesha kemis and traditional clothes. Custom orders welcome.' },
  { owner: 9004, first: 'Abel', user: 'abel_kicks', name: 'Kicks Adama', city: 'Adama', phone: '0944 556 677', status: 'active',
    description: 'Sneakers and shoes for every day. Free delivery inside Adama.' },
  { owner: 9005, first: 'Meron', user: 'meron_tech', name: 'Hawassa Tech Store', city: 'Hawassa', phone: '0955 667 788', status: 'active', unlinked: true,
    description: 'Tablets, phones and accessories.' },
  { owner: 9006, first: 'Yonas', user: 'yonas_shop', name: 'Yonas General', city: 'Mekelle', phone: '0966 778 899', status: 'disabled',
    description: '' },
];

const items = [
  // [shopIndex, title, price, category, sub, condition, brand, sizes, description, images[]]
  [1, 'iPhone 14 Pro 256GB Deep Purple', 118000, 'phones', 'Smartphones', 'used', 'Apple', [],
    'Very clean, battery health 89%. Face ID works perfectly. Comes with original box and cable.',
    [['#ece7f5', 'phoneBack', '#5b4a7a', '#3a2f52'], ['#ece7f5', 'phone', '#2d2540', '#a18cd1', '#fbc2eb']]],
  [1, 'Samsung Galaxy S24 Ultra 512GB', 145000, 'phones', 'Smartphones', 'new', 'Samsung', [],
    'Brand new, sealed in box. 1 year warranty from shop.', [['#e3ecf3', 'phone', '#2b2f36', '#2193b0', '#6dd5ed']]],
  [1, 'Tecno Camon 30 Pro 5G', 32500, 'phones', 'Smartphones', 'new', 'Tecno', [],
    '12GB RAM + 512GB. Two colours available.', [['#e8f3ec', 'phone', '#1f3b2c', '#11998e', '#38ef7d']]],
  [1, 'Redmi Note 13 — 8/256', 24800, 'phones', 'Smartphones', 'new', 'Xiaomi', [],
    'New in box with charger.', [['#fdf0e3', 'phoneBack', '#e9893c', '#c86a22']]],
  [1, 'Nokia 105 (2024) dual SIM', 2300, 'phones', 'Smartphones', 'new', 'Nokia', [],
    'Long battery life. FM radio. Great for parents.', [['#e7eef7', 'basic', '#28364a']]],
  [1, 'Wireless earbuds with charging case', 3200, 'phones', 'Accessories', 'new', 'Oraimo', [],
    'Clear sound, 30 hour battery with case.', [['#eef3e4', 'buds', '#f7f7f4']]],
  [1, 'iPad 10th gen 64GB Wi-Fi', 52000, 'phones', 'Smartphones', 'used', 'Apple', [],
    'Used for 4 months. No scratches.', [['#f2ecdf', 'tablet', '#c9ccd1', '#f6d365', '#fda085']]],
  [1, 'Samsung Galaxy Tab A9+', 27500, 'phones', 'Smartphones', 'new', 'Samsung', [],
    '11 inch screen, 4/64GB.', [['#e5edf2', 'tablet', '#2f3640', '#4facfe', '#00f2fe']]],
  [0, 'Classic brown leather jacket', 6500, 'clothing', 'Men', 'new', 'Zara', ['M', 'L', 'XL'],
    'Soft genuine leather. Fits true to size.', [['#f1ebe4', 'jacket', '#5a3b28', '#c79a6b']]],
  [0, 'Plain cotton T-shirt (3 colours)', 650, 'clothing', 'Men', 'new', '', ['S', 'M', 'L', 'XL', 'XXL'],
    '100% cotton. Black, white and olive.', [['#eef1ea', 'tshirt', '#3c4a32', '#2a3522'], ['#f4f4f1', 'tshirt', '#fafafa', '#dcdcdc']]],
  [0, 'Satin evening dress — emerald', 4800, 'clothing', 'Women', 'new', '', ['S', 'M', 'L'],
    'Elegant satin dress for weddings and parties.', [['#e6f1ea', 'dress', '#10773f', '#0b5c30']]],
  [0, 'Summer floral dress', 2200, 'clothing', 'Women', 'new', 'H&M', ['XS', 'S', 'M'],
    'Light and comfortable.', [['#fdeef0', 'dress', '#f28aa0', '#ffffff']]],
  [0, 'Kids hoodie — yellow', 1400, 'clothing', 'Kids', 'new', '', ['XS', 'S'],
    'Warm fleece hoodie for 4–8 years.', [['#fff6dc', 'jacket', '#fbaa10', '#e18f00']]],
  [0, 'Leather tote bag', 3900, 'clothing', 'Women', 'new', '', [],
    'Spacious tote, fits a laptop.', [['#f3ece4', 'bag', '#a0643c', '#5a3b28']]],
  [2, 'Handwoven Habesha kemis — green tibeb', 12500, 'clothing', 'Women', 'new', '', ['S', 'M', 'L'],
    'Handwoven cotton with green and gold tibeb. Made in Bahir Dar.', [['#f4f1e8', 'kemis']]],
  [2, 'Habesha kemis for holidays', 9800, 'clothing', 'Women', 'new', '', ['M', 'L', 'XL'],
    'Perfect for Meskel and Timket.', [['#eef3ee', 'kemis']]],
  [2, 'Men\'s traditional shirt', 3500, 'clothing', 'Men', 'new', '', ['M', 'L', 'XL'],
    'White cotton with tibeb collar.', [['#f5f3ea', 'tshirt', '#fbfaf5', '#10773f']]],
  [3, 'White everyday sneakers', 3800, 'clothing', 'Men', 'new', 'Nike', ['40', '41', '42', '43', '44'],
    'Comfortable and easy to clean.', [['#eceff1', 'sneaker', '#f9f9f9', '#d9dde0']]],
  [3, 'Running shoes — black/green', 4500, 'clothing', 'Men', 'new', 'Adidas', ['39', '40', '41', '42'],
    'Lightweight with good grip.', [['#e6f1ea', 'sneaker', '#1d2320', '#10773f']]],
  [3, 'Grey slip-on casual shoes', 2900, 'clothing', 'Men', 'used', '', ['42', '43'],
    'Worn twice. Like new.', [['#eeeeec', 'sneaker', '#9da3a6', '#ffffff']]],
  [4, 'Infinix Hot 40i 128GB', 14200, 'phones', 'Smartphones', 'new', 'Infinix', [],
    'New in box, 1 year warranty.', [['#e4eef6', 'phone', '#203040', '#4568dc', '#b06ab3']]],
  [5, 'Used jeans', 900, 'clothing', 'Men', 'used', '', ['M'], '', [['#e5eaf2', 'tshirt', '#3b5b8c', '#2a4570']]],
];

async function main() {
  await db.ready;
  if (process.argv.includes('--reset')) {
    await db.exec('TRUNCATE favorites, products, shops, users RESTART IDENTITY CASCADE');
    console.log('Cleared existing data.');
  } else if ((await db.one('SELECT COUNT(*) AS n FROM shops')).n > 0) {
    console.log('Shops already exist — nothing seeded. Use "npm run seed -- --reset" to start over.');
    return;
  }

  const shopIds = [];
  for (const [i, s] of shops.entries()) {
    // "unlinked" = registered by the admin, owner has not opened Waga yet
    if (!s.unlinked) {
      await db.run('INSERT INTO users (id, first_name, username) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [s.owner, s.first, s.user]);
    }
    const row = await db.one(`
      INSERT INTO shops (owner_id, claim_code, name, description, phone, telegram, city, status, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() - $9::interval) RETURNING id
    `, [s.unlinked ? null : s.owner, await db.newClaimCode(), s.name, s.description, s.phone, s.user, s.city, s.status, `${20 - i * 3} days`]);
    shopIds.push(row.id);
  }

  for (const [i, [si, title, price, cat, sub, cond, brand, sizes, desc, imgs]] of items.entries()) {
    const images = [];
    for (const [bg, art, ...args] of imgs) images.push(await makeImage(bg, art, ...args));
    await db.run(`
      INSERT INTO products (shop_id, title, price, category, subcategory, condition, brand, sizes, description, images, views, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now() - $12::interval)
    `, [shopIds[si], title, price, cat, sub, cond, brand, JSON.stringify(sizes), desc, JSON.stringify(images),
      Math.floor(Math.random() * 240), `${(items.length - i) * 5} hours`]);
  }
  console.log(`Seeded ${shops.length} shops and ${items.length} items.`);
}

main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
