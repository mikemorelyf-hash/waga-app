const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const compression = require('compression');

const config = require('./config');
const db = require('./db');
const storage = require('./storage');
const {
  telegramUser, requireUser, requireAdmin, signAdminToken, checkAdminPassword,
  verifySharedPhone, cleanPhone, saveVerifiedPhone,
} = require('./auth');
const { notify, sendInquiry, startBot } = require('./telegram');
const itemLinks = require('./itemlinks');
const offers = require('./offers');
const samples = require('./samples');

const { CATALOG, CONDITIONS, CITIES, ROOT, SUB_BRANDS, COMING_SOON, OFFER_LIMITS, COMPLAINT_REASONS } = config;
const BRAND_BY_ID = Object.fromEntries(Object.values(SUB_BRANDS).flat().map((b) => [b.id, b]));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // real visitor IP behind the host's proxy (used for login limits)
app.use(compression()); // gzip text responses (pages, scripts, JSON) — about 4x smaller
// Local testing only: SIMULATE_LATENCY_MS delays every response, like a slow mobile network
const SIMULATED_LAG = config.DEV_MODE ? Number(process.env.SIMULATE_LATENCY_MS) || 0 : 0;
if (SIMULATED_LAG) app.use((_req, _res, next) => setTimeout(next, SIMULATED_LAG));
app.use(express.json({ limit: '200kb' }));

// ── Helpers ──────────────────────────────────────────────────
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};
// Wraps a route so thrown errors (sync or async) become JSON responses
const route = (fn) => (req, res, next) => {
  Promise.resolve()
    .then(() => fn(req, res))
    .then((out) => { if (out !== undefined && !res.headersSent) res.json(out); })
    .catch(next);
};

const htmlEsc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const isUpload = (p) => typeof p === 'string' && /^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(p);
const getShopByOwner = (userId) => db.one('SELECT * FROM shops WHERE owner_id = $1', [userId]);

// Builds "$1, $2, ..." placeholders while collecting values
function params() {
  const values = [];
  const add = (v) => { values.push(v); return `$${values.length}`; };
  return { values, add };
}

// ── Uploads ──────────────────────────────────────────────────
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml' };
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024, files: 2 },
  fileFilter: (_req, file, cb) => cb(null, Boolean(EXT[file.mimetype])),
});

// Checks the file really is a JPG/PNG/WEBP (not just named like one)
function looksLikeImage(buf, ext) {
  if (ext === 'jpg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (ext === 'png') return buf.subarray(0, 4).toString('hex') === '89504e47';
  if (ext === 'webp') return buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  return false;
}

// Saves the photo, plus an optional small copy ("thumb") used in lists so they load fast.
// The small copy is stored next to it as <name>-t.<ext>.
const uploadFields = upload.fields([{ name: 'image', maxCount: 1 }, { name: 'thumb', maxCount: 1 }]);
async function storeUpload(req) {
  const file = req.files?.image?.[0];
  if (!file) fail(400, 'Please choose a JPG, PNG or WEBP image under 6 MB.');
  const ext = EXT[file.mimetype];
  if (!looksLikeImage(file.buffer, ext)) fail(400, 'That file is not a valid image.');
  const id = crypto.randomBytes(12).toString('hex');
  await storage.save(`${id}.${ext}`, file.buffer, file.mimetype);
  const thumb = req.files?.thumb?.[0];
  if (thumb && EXT[thumb.mimetype] === ext && looksLikeImage(thumb.buffer, ext)) {
    await storage.save(`${id}-t.${ext}`, thumb.buffer, thumb.mimetype);
  }
  return { url: `/uploads/${id}.${ext}` };
}

// ── Mini App API ─────────────────────────────────────────────
const api = express.Router();
api.use(telegramUser);

api.get('/meta', route(async (req) => {
  // The app asks for this once every time it opens, so it doubles as the open counter
  if (req.user) db.recordOpen(req.user.id).catch((err) => console.warn('Could not count app open:', err.message));
  const shop = req.user ? await getShopByOwner(req.user.id) : null;
  const me = req.user ? await db.one('SELECT phone, phone_verified_at FROM users WHERE id = $1', [req.user.id]) : null;
  return {
    catalog: CATALOG,
    comingSoon: COMING_SOON,
    conditions: CONDITIONS,
    cities: CITIES,
    brands: Object.fromEntries(Object.entries(SUB_BRANDS).map(([sub, list]) => [sub, list.map(({ id, label }) => ({ id, label }))])),
    appLink: config.APP_LINK,
    support: config.SUPPORT_TELEGRAM,
    user: req.user ? { ...req.user, hasPhone: Boolean(me && me.phone), phoneVerified: Boolean(me && me.phone_verified_at) } : null,
    // Offers need the sellers channel; until the admin connects it, the app doesn't show them
    offers: offers.getChannel() ? { maxDays: OFFER_LIMITS.maxDays, reasons: COMPLAINT_REASONS } : null,
    shop: shop ? { id: shop.id, name: shop.name, status: shop.status } : null,
  };
}));

api.post('/upload', requireUser, uploadFields, route((req) => storeUpload(req)));

// Public product list with filters
api.get('/products', route(async (req) => {
  const q = req.query;
  const { values, add } = params();
  const where = [`p.status = 'active'`, `s.status = 'active'`];
  if (COMING_SOON.length) where.push(`p.subcategory NOT IN (${COMING_SOON.map((s) => add(s)).join(', ')})`);

  if (CATALOG[q.category]) where.push(`p.category = ${add(q.category)}`);
  if (q.sub) where.push(`p.subcategory = ${add(text(q.sub, 60))}`);
  if (CONDITIONS[q.condition]) where.push(`p.condition = ${add(q.condition)}`);
  const brand = BRAND_BY_ID[q.brand];
  if (brand) {
    where.push(`(${brand.words.map((w) => `lower(p.brand) = ${add(w)} OR p.title ILIKE ${add(`%${w}%`)}`).join(' OR ')})`);
  }
  if (q.city) where.push(`s.city = ${add(text(q.city, 60))}`);
  if (q.shop) where.push(`p.shop_id = ${add(Number(q.shop) || 0)}`);
  if (Number(q.min) > 0) where.push(`p.price >= ${add(Math.round(Number(q.min)))}`);
  if (Number(q.max) > 0) where.push(`p.price <= ${add(Math.round(Number(q.max)))}`);
  if (q.q) {
    const like = add(`%${text(q.q, 80)}%`);
    where.push(`(p.title ILIKE ${like} OR p.brand ILIKE ${like} OR p.subcategory ILIKE ${like} OR s.name ILIKE ${like})`);
  }

  const order = { price_asc: 'p.price ASC, p.id DESC', price_desc: 'p.price DESC, p.id DESC', popular: 'p.views DESC, p.id DESC' }[q.sort] || 'p.id DESC';
  const limit = Math.min(Number(q.limit) || 20, 50);
  const offset = Math.max(Math.floor(Number(q.offset)) || 0, 0);
  const uid = add(req.user ? req.user.id : 0);

  const rows = await db.all(`
    SELECT p.*, s.name AS shop_name, s.city AS city, s.is_sample AS sample,
           s.logo AS shop_logo, s.phone AS shop_phone, s.telegram AS shop_telegram,
           EXISTS(SELECT 1 FROM favorites f WHERE f.product_id = p.id AND f.user_id = ${uid}) AS is_fav
    FROM products p JOIN shops s ON s.id = p.shop_id
    WHERE ${where.join(' AND ')}
    ORDER BY ${order}
    LIMIT ${limit} OFFSET ${offset}
  `, values);
  return { items: rows, hasMore: rows.length === limit };
}));

api.get('/products/:id', route(async (req) => {
  const uid = req.user ? req.user.id : 0;
  const p = await db.one(`
    SELECT p.*, EXISTS(SELECT 1 FROM favorites f WHERE f.product_id = p.id AND f.user_id = $1) AS is_fav
    FROM products p WHERE p.id = $2
  `, [uid, Number(req.params.id) || 0]);
  if (!p) fail(404, 'This item is no longer available.');
  const shop = await db.one('SELECT id, owner_id, name, description, phone, telegram, city, logo, status, is_sample, created_at FROM shops WHERE id = $1', [p.shop_id]);
  const isOwner = Boolean(uid) && shop.owner_id === uid;
  if (!isOwner && (shop.status !== 'active' || p.status === 'hidden')) fail(404, 'This item is no longer available.');
  if (!isOwner && COMING_SOON.includes(p.subcategory)) fail(404, `${p.subcategory} is coming soon.`);

  const [{ n }, myOffer] = await Promise.all([
    db.one(`SELECT COUNT(*) AS n FROM products WHERE shop_id = $1 AND status = 'active' AND NOT (subcategory = ANY($2))`, [shop.id, COMING_SOON]),
    uid ? db.one(`SELECT id, price, deadline FROM offers WHERE user_id = $1 AND product_id = $2 AND status = 'open' AND deadline > now()`, [uid, p.id]) : null,
    isOwner ? null : db.run('UPDATE products SET views = views + 1 WHERE id = $1', [p.id]),
  ]);
  delete shop.owner_id;
  return { product: p, shop: { ...shop, listings: n }, isOwner, myOffer: myOffer || null };
}));

api.get('/shops/:id', route(async (req) => {
  const shop = await db.one('SELECT id, name, description, phone, telegram, city, logo, status, is_sample, created_at FROM shops WHERE id = $1', [Number(req.params.id) || 0]);
  if (!shop || shop.status !== 'active') fail(404, 'This shop is not available.');
  const products = await db.all(`
    SELECT p.*, EXISTS(SELECT 1 FROM favorites f WHERE f.product_id = p.id AND f.user_id = $1) AS is_fav
    FROM products p WHERE p.shop_id = $2 AND p.status = 'active' AND NOT (p.subcategory = ANY($3)) ORDER BY p.id DESC
  `, [req.user ? req.user.id : 0, shop.id, COMING_SOON]);
  return { shop, products };
}));

// Favorites
api.get('/favorites', requireUser, route(async (req) => ({
  items: await db.all(`
    SELECT p.*, s.name AS shop_name, s.city AS city, s.is_sample AS sample,
           s.logo AS shop_logo, s.phone AS shop_phone, s.telegram AS shop_telegram, true AS is_fav
    FROM favorites f JOIN products p ON p.id = f.product_id JOIN shops s ON s.id = p.shop_id
    WHERE f.user_id = $1 AND p.status != 'hidden' AND s.status = 'active'
    ORDER BY f.created_at DESC
  `, [req.user.id]),
})));

api.post('/favorites/:id', requireUser, route(async (req) => {
  const pid = Number(req.params.id) || 0;
  if (!(await db.one('SELECT 1 FROM products WHERE id = $1', [pid]))) fail(404, 'Item not found.');
  const removed = await db.run('DELETE FROM favorites WHERE user_id = $1 AND product_id = $2', [req.user.id, pid]);
  if (removed) return { saved: false };
  await db.run('INSERT INTO favorites (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.user.id, pid]);
  return { saved: true };
}));

// ── Inquiries: a customer contacts a seller about an item ────
// The Waga bot sends the seller a card with the full item details and the customer's
// contact (name, @username, Telegram ID, and phone if the customer chose to share it).
const recentInquiries = new Map();

async function shopRecipient(shop) {
  if (shop.owner_id) return shop.owner_id;
  if (shop.telegram) {
    const u = await db.one('SELECT id FROM users WHERE lower(username) = lower($1)', [shop.telegram]);
    if (u) return u.id;
  }
  return null;
}

function inquiryCard(p, shop, buyer) {
  const cat = CATALOG[p.category];
  const name = [buyer.first_name, buyer.last_name].filter(Boolean).join(' ') || 'Customer';
  const itemLines = [
    `<b>${htmlEsc(p.title)}</b>`,
    `💰 <b>ETB ${Number(p.price).toLocaleString('en-US')}</b>`,
    `📦 ${[CONDITIONS[p.condition], p.brand, cat ? `${cat.label} › ${p.subcategory}` : p.subcategory].filter(Boolean).map(htmlEsc).join(' · ')}`,
    p.sizes && p.sizes.length ? `📏 Sizes: ${htmlEsc(p.sizes.join(', '))}` : '',
    `🏪 ${htmlEsc(shop.name)} · ${htmlEsc(shop.city)} · item #${p.id}`,
  ].filter(Boolean);
  const buyerLines = [
    `👤 <b>Customer:</b> <a href="tg://user?id=${buyer.id}">${htmlEsc(name)}</a>${buyer.username ? ` (@${htmlEsc(buyer.username)})` : ''}`,
    `📞 <b>Phone:</b> ${buyer.phone ? htmlEsc(buyer.phone) : 'not shared'}`,
    `🆔 Telegram ID: <code>${buyer.id}</code>`,
  ];
  const head = '🛒 <b>New inquiry on Waga</b>';
  const desc = (p.description || '').trim();
  const build = (maxDesc) => [head, '', ...itemLines,
    ...(desc && maxDesc ? [`📝 ${htmlEsc(desc.length > maxDesc ? `${desc.slice(0, maxDesc)}…` : desc)}`] : []),
    '', ...buyerLines].join('\n');
  const text = build(1500);
  let caption = build(400);
  if (caption.length > 1000) caption = build(0); // Telegram photo captions are limited
  // Reply button only with a username: a tg://user button can make Telegram reject the whole
  // card if the customer's privacy settings block it. The customer's name above is a link anyway.
  const buttons = buyer.username ? [[{ text: '💬 Reply to customer', url: `https://t.me/${buyer.username}` }]] : [];
  if (config.PUBLIC_URL) buttons.push([{ text: '🔎 View item', web_app: { url: `${config.PUBLIC_URL}/?p=${p.id}` } }]);
  const img = (p.images || [])[0];
  const photoUrl = img && /\.(jpg|png|webp)$/.test(img) && config.PUBLIC_URL ? `${config.PUBLIC_URL}${img}` : null;
  return { text, caption, photoUrl, buttons };
}

api.post('/inquiry', requireUser, route(async (req) => {
  const p = await db.one('SELECT * FROM products WHERE id = $1', [Number(req.body.productId) || 0]);
  if (!p || p.status === 'hidden') fail(404, 'This item is no longer available.');
  const shop = await db.one('SELECT * FROM shops WHERE id = $1', [p.shop_id]);
  if (!shop || shop.status !== 'active') fail(404, 'This item is no longer available.');

  // A phone the customer just shared in the app (kept for next time)
  const shared = text(req.body.phone, 20).replace(/[^\d+]/g, '');
  // (never over a number Telegram confirmed: this one comes from the app unchecked)
  if (shared.replace(/\D/g, '').length >= 9) await db.run('UPDATE users SET phone = $1 WHERE id = $2 AND phone_verified_at IS NULL', [shared, req.user.id]);
  const buyer = await db.one('SELECT id, first_name, last_name, username, phone FROM users WHERE id = $1', [req.user.id]);

  const recipient = await shopRecipient(shop);
  if (recipient === req.user.id) return { sent: false, reason: 'own item' };
  const card = inquiryCard(p, shop, buyer);

  // Don't send the same card twice within 10 minutes
  const key = `${req.user.id}:${p.id}`;
  if (Date.now() - (recentInquiries.get(key) || 0) < 10 * 60 * 1000) return { sent: true, repeat: true };
  if (!recipient) return { sent: false, reason: 'seller has not opened Waga yet', ...(config.DEV_MODE ? { preview: card.text } : {}) };

  const r = await sendInquiry(recipient, card);
  if (r.ok) recentInquiries.set(key, Date.now());
  else console.warn(`Inquiry for item ${p.id} not delivered to ${recipient}: ${r.error}`);
  return { sent: r.ok, ...(config.DEV_MODE ? { preview: card.text, error: r.error } : {}) };
}));

// ── Offers: shoppers tell all sellers what they would pay ────
// What happens in Telegram (posting, "Show phone", deadlines) is in offers.js.

// Is my phone number confirmed by Telegram? The bot also gets the number when it is shared, so the
// app asks this again if the signed copy it sent to POST /me/phone could not be used.
const phoneState = async (userId) => {
  const u = await db.one('SELECT phone, phone_verified_at FROM users WHERE id = $1', [userId]);
  return { verified: Boolean(u.phone_verified_at), phone: u.phone_verified_at ? u.phone : '' };
};
api.get('/me/phone', requireUser, route((req) => phoneState(req.user.id)));
api.post('/me/phone', requireUser, route(async (req) => {
  const phone = verifySharedPhone(text(req.body.response, 2000), req.user.id)
    || (config.DEV_MODE ? cleanPhone(req.body.devPhone) : ''); // browser tests have no Telegram
  if (phone) await saveVerifiedPhone(req.user.id, phone);
  return phoneState(req.user.id);
}));

// The last day an offer runs ("2026-12-11") → the moment that day ends in Ethiopia (UTC+3)
function offerDeadline(day) {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? Date.parse(`${day}T00:00:00+03:00`) : NaN;
  const end = start + 24 * 3600 * 1000;
  if (!(end > Date.now())) fail(400, 'Please choose a deadline.');
  if (start > Date.now() + OFFER_LIMITS.maxDays * 24 * 3600 * 1000) fail(400, `The deadline can be at most ${OFFER_LIMITS.maxDays} days away.`);
  return new Date(end);
}

api.post('/offers', requireUser, route(async (req) => {
  if (!offers.getChannel()) fail(503, 'Offers are not open yet.');
  const me = await db.one('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (me.offers_blocked) fail(403, 'You can\'t send offers right now. Please contact Waga support.');
  if (!me.phone_verified_at) fail(403, 'Please share your phone number first.');

  const p = await db.one(`
    SELECT p.*, s.owner_id FROM products p JOIN shops s ON s.id = p.shop_id
    WHERE p.id = $1 AND p.status = 'active' AND s.status = 'active'
  `, [Number(req.body.productId) || 0]);
  if (!p || COMING_SOON.includes(p.subcategory)) fail(404, 'This item is no longer available.');
  if (p.owner_id === me.id) fail(400, 'This is your own item.');
  const price = Math.round(Number(req.body.price));
  if (!(price > 0) || price > 10_000_000) fail(400, 'Please enter your price in Birr.');
  if (!Object.hasOwn(CONDITIONS, String(req.body.condition))) fail(400, 'Please choose new or used.');
  const deadline = offerDeadline(req.body.until);

  const n = await db.one(`
    SELECT COUNT(*) FILTER (WHERE status = 'open' AND deadline > now()) AS open,
           COUNT(*) FILTER (WHERE created_at > now() - interval '24 hours') AS today
    FROM offers WHERE user_id = $1
  `, [me.id]);
  if (n.open >= OFFER_LIMITS.open) fail(429, `You can have ${OFFER_LIMITS.open} open offers at a time. Cancel one first.`);
  if (n.today >= OFFER_LIMITS.perDay) fail(429, 'You sent many offers today. Please try again tomorrow.');

  const row = await db.one(`
    INSERT INTO offers (user_id, product_id, title, image, list_price, price, condition, deadline, name, phone)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING RETURNING id
  `, [me.id, p.id, p.title, p.images[0] || '', p.price, price, req.body.condition, deadline.toISOString(),
    text([me.first_name, me.last_name].filter(Boolean).join(' '), 60) || 'Shopper', me.phone]);
  if (!row) fail(409, 'You already have an open offer for this item.');
  await offers.postOffer(row.id); // if Telegram is busy it is posted a little later
  return { id: row.id };
}));

api.get('/me/offers', requireUser, route(async (req) => ({
  offers: await db.all(`
    SELECT o.id, o.product_id, o.title, o.image, o.list_price, o.price, o.condition, o.deadline, o.closed_reason, o.created_at,
      CASE WHEN o.status = 'open' AND o.deadline > now() THEN 'open' ELSE 'closed' END AS status,
      COALESCE((SELECT json_agg(json_build_object('id', v.shop_id, 'name', v.shop_name, 'at', v.first_at,
          'reported', EXISTS (SELECT 1 FROM complaints c WHERE c.offer_id = o.id AND c.shop_id = v.shop_id AND c.status = 'open')) ORDER BY v.first_at)
        FROM offer_views v WHERE v.offer_id = o.id AND v.shop_id IS NOT NULL), '[]') AS sellers
    FROM offers o WHERE o.user_id = $1 ORDER BY o.id DESC LIMIT 50
  `, [req.user.id]),
})));

async function myOffer(req) {
  const o = await db.one('SELECT * FROM offers WHERE id = $1 AND user_id = $2', [Number(req.params.id) || 0, req.user.id]);
  if (!o) fail(404, 'Offer not found.');
  return o;
}

api.post('/me/offers/:id/cancel', requireUser, route(async (req) => {
  await offers.closeOffer((await myOffer(req)).id, 'shopper');
  return { ok: true };
}));

// A complaint about a seller who opened the shopper's number. Also used by the admin, for shoppers who call.
async function addComplaint(offer, body, byAdmin) {
  const v = await db.one('SELECT shop_id, shop_name FROM offer_views WHERE offer_id = $1 AND shop_id = $2', [offer.id, Number(body.shopId) || 0]);
  if (!v) fail(400, 'Please choose the seller.');
  const reason = Object.hasOwn(COMPLAINT_REASONS, body.reason) ? body.reason : fail(400, 'Please choose what happened.');
  const open = await db.one(`SELECT 1 FROM complaints WHERE offer_id = $1 AND shop_id = $2 AND status = 'open'`, [offer.id, v.shop_id]);
  if (open) fail(409, 'There is already an open complaint about this seller.');
  await db.run('INSERT INTO complaints (offer_id, shop_id, shop_name, reason, note, by_admin) VALUES ($1, $2, $3, $4, $5, $6)',
    [offer.id, v.shop_id, v.shop_name, reason, text(body.note, 1000), byAdmin]);
  return v;
}

api.post('/me/offers/:id/complaint', requireUser, route(async (req) => {
  const o = await myOffer(req);
  const v = await addComplaint(o, req.body, false);
  // Tell the admin on Telegram right away (if SUPPORT_TELEGRAM has opened Waga)
  const boss = config.SUPPORT_TELEGRAM && await db.one('SELECT id FROM users WHERE lower(username) = lower($1)', [config.SUPPORT_TELEGRAM]);
  if (boss) {
    notify(boss.id, `⚠️ <b>New complaint</b>\n${htmlEsc(o.name)} (${htmlEsc(o.phone)}) about <b>${htmlEsc(v.shop_name)}</b>: `
      + `${htmlEsc(COMPLAINT_REASONS[req.body.reason])}\n\nOpen the admin console → Offers → Complaints.`, false);
  }
  return { ok: true };
}));

// ── Shops (used by the owner and the admin) ──────────────────
function readShopBody(body) {
  const shop = {
    name: text(body.name, 60),
    description: text(body.description, 500),
    phone: text(body.phone, 20).replace(/[^\d+ ]/g, ''),
    telegram: text(body.telegram, 40).replace(/^@/, '').replace(/[^\w]/g, ''),
    city: CITIES.includes(body.city) ? body.city : '',
    logo: isUpload(body.logo) ? body.logo : null,
  };
  if (shop.name.length < 2) fail(400, 'Please enter the shop name.');
  if (shop.phone.replace(/\D/g, '').length < 9) fail(400, 'Please enter a valid phone number.');
  if (!shop.city) fail(400, 'Please choose a city.');
  return shop;
}

async function updateShop(id, s) {
  await db.run(
    'UPDATE shops SET name=$1, description=$2, phone=$3, telegram=$4, city=$5, logo=$6 WHERE id = $7',
    [s.name, s.description, s.phone, s.telegram, s.city, s.logo, id],
  );
}

api.get('/me/shop', requireUser, route(async (req) => {
  const shop = await getShopByOwner(req.user.id);
  if (!shop) return { shop: null };
  const products = await db.all('SELECT * FROM products WHERE shop_id = $1 ORDER BY id DESC', [shop.id]);
  const stats = {
    listings: products.filter((p) => p.status === 'active').length,
    sold: products.filter((p) => p.status === 'sold').length,
    views: products.reduce((n, p) => n + p.views, 0),
  };
  const ch = offers.getChannel();
  return { shop, products, stats, sellersChannel: ch && shop.status === 'active' && !shop.offers_blocked ? ch.link : '' };
}));

// Shops are registered by the admin. The owner links their shop by entering the shop code.
const claimAttempts = new Map();
api.post('/me/claim', requireUser, route(async (req) => {
  if (await getShopByOwner(req.user.id)) fail(409, 'You already have a shop.');
  const a = claimAttempts.get(req.user.id) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 3600 * 1000) Object.assign(a, { n: 0, t: Date.now() });
  if (a.n >= 10) fail(429, 'Too many tries. Please try again in an hour.');
  const code = text(req.body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const linked = code && await db.run('UPDATE shops SET owner_id = $1 WHERE claim_code = $2 AND owner_id IS NULL AND NOT is_sample', [req.user.id, code]);
  if (!linked) {
    a.n += 1;
    claimAttempts.set(req.user.id, a);
    fail(404, 'That code is not valid. Please check it with Waga.');
  }
  claimAttempts.delete(req.user.id);
  return { shop: await getShopByOwner(req.user.id) };
}));

api.put('/me/shop', requireUser, route(async (req) => {
  const shop = await getShopByOwner(req.user.id);
  if (!shop) fail(404, 'You do not have a shop yet.');
  await updateShop(shop.id, readShopBody(req.body));
  return { shop: await getShopByOwner(req.user.id) };
}));

// ── Seller: my products ──────────────────────────────────────
function readProductBody(body) {
  const category = CATALOG[body.category] ? body.category : null;
  if (!category) fail(400, 'Please choose a category.');
  const p = {
    title: text(body.title, 80),
    price: Math.round(Number(body.price)),
    category,
    subcategory: CATALOG[category].subcategories.includes(body.subcategory) ? body.subcategory : '',
    condition: CONDITIONS[body.condition] ? body.condition : 'new',
    brand: text(body.brand, 40),
    sizes: (Array.isArray(body.sizes) ? body.sizes : []).filter((s) => CATALOG[category].sizes.includes(s)),
    description: text(body.description, 2000),
    images: (Array.isArray(body.images) ? body.images : []).filter(isUpload).slice(0, 6),
  };
  if (p.title.length < 3) fail(400, 'Please enter a title for your item.');
  if (!(p.price > 0) || p.price > 10_000_000) fail(400, 'Please enter a valid price in Birr.');
  if (!p.subcategory) fail(400, 'Please choose a type.');
  if (COMING_SOON.includes(p.subcategory)) fail(400, `${p.subcategory} is coming soon. You can't list items there yet.`);
  if (!p.images.length) fail(400, 'Please add at least one photo.');
  return p;
}
const productValues = (p) => [p.title, p.price, p.category, p.subcategory, p.condition, p.brand,
  JSON.stringify(p.sizes), p.description, JSON.stringify(p.images)];

async function myProduct(req) {
  const shop = await getShopByOwner(req.user.id);
  if (!shop) fail(404, 'You do not have a shop yet.');
  const p = await db.one('SELECT * FROM products WHERE id = $1 AND shop_id = $2', [Number(req.params.id) || 0, shop.id]);
  if (!p) fail(404, 'Item not found.');
  return p;
}

api.post('/me/products', requireUser, route(async (req) => {
  const shop = await getShopByOwner(req.user.id);
  if (!shop) fail(400, 'You do not have a shop yet.');
  if (shop.status === 'disabled') fail(403, 'Your shop is deactivated. Please contact Waga support.');
  const row = await db.one(`
    INSERT INTO products (title, price, category, subcategory, condition, brand, sizes, description, images, shop_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id
  `, [...productValues(readProductBody(req.body)), shop.id]);
  return { id: row.id };
}));

api.put('/me/products/:id', requireUser, route(async (req) => {
  const p = await myProduct(req);
  await db.run(`
    UPDATE products SET title=$1, price=$2, category=$3, subcategory=$4, condition=$5, brand=$6,
      sizes=$7, description=$8, images=$9 WHERE id = $10
  `, [...productValues(readProductBody(req.body)), p.id]);
  return { id: p.id };
}));

api.patch('/me/products/:id', requireUser, route(async (req) => {
  const p = await myProduct(req);
  if (p.status === 'hidden') fail(403, 'This item was removed by Waga and cannot be changed.');
  const status = req.body.status === 'sold' ? 'sold' : 'active';
  await db.run('UPDATE products SET status = $1 WHERE id = $2', [status, p.id]);
  return { status };
}));

api.delete('/me/products/:id', requireUser, route(async (req) => {
  const p = await myProduct(req);
  await db.run('DELETE FROM products WHERE id = $1', [p.id]);
  return { ok: true };
}));

// ── Admin API ────────────────────────────────────────────────
const admin = express.Router();

const loginAttempts = new Map();
admin.post('/login', route((req) => {
  const ip = req.ip;
  const a = loginAttempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60 * 1000) Object.assign(a, { n: 0, t: Date.now() });
  if (a.n >= 10) fail(429, 'Too many attempts. Try again in 15 minutes.');
  if (!checkAdminPassword(req.body.password)) {
    a.n += 1;
    loginAttempts.set(ip, a);
    fail(401, 'Wrong password.');
  }
  loginAttempts.delete(ip);
  return { token: signAdminToken() };
}));

admin.use(requireAdmin);

admin.get('/stats', route(async () => ({ samplesMissing: await samples.missingSamples(), ...(await db.one(`
  SELECT
    (SELECT COUNT(*) FROM shops) AS shops,
    (SELECT COUNT(*) FROM shops WHERE owner_id IS NULL AND NOT is_sample) AS unlinked,
    (SELECT COUNT(*) FROM shops WHERE status = 'active') AS active,
    (SELECT COUNT(*) FROM shops WHERE status = 'disabled') AS disabled,
    (SELECT COUNT(*) FROM products p JOIN shops s ON s.id = p.shop_id WHERE p.status = 'active' AND s.status = 'active') AS products,
    (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM offers WHERE status = 'open' AND deadline > now()) AS offers,
    (SELECT COUNT(*) FROM complaints WHERE status = 'open') AS complaints,
    (SELECT COUNT(*) FROM products p JOIN shops s ON s.id = p.shop_id WHERE s.is_sample) AS samples
`)) })));

// How many people open the app, and which items get looked at most
admin.get('/insights', route(async () => {
  const T = db.today;
  const [opens, daily, top, ads] = await Promise.all([
    db.one(`
      SELECT
        (SELECT COUNT(*) FROM app_opens WHERE day = ${T}) AS today_people,
        (SELECT COALESCE(SUM(opens), 0) FROM app_opens WHERE day = ${T}) AS today_opens,
        (SELECT COUNT(DISTINCT user_id) FROM app_opens WHERE day > ${T} - 7) AS week_people,
        (SELECT COUNT(DISTINCT user_id) FROM app_opens WHERE day > ${T} - 30) AS month_people,
        (SELECT COUNT(DISTINCT user_id) FROM app_opens) AS all_people,
        (SELECT COALESCE(SUM(views), 0) FROM products) AS item_views
    `),
    db.all(`
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COUNT(o.user_id) AS people, COALESCE(SUM(o.opens), 0) AS opens
      FROM (SELECT ${T} - k AS day FROM generate_series(0, 13) AS k) d
      LEFT JOIN app_opens o ON o.day = d.day
      GROUP BY d.day ORDER BY d.day
    `),
    db.all(`
      SELECT p.id, p.title, p.price, p.images, p.views, p.status, p.subcategory,
             s.id AS shop_id, s.name AS shop_name, s.is_sample AS sample
      FROM products p JOIN shops s ON s.id = p.shop_id
      WHERE p.views > 0
      ORDER BY p.views DESC, p.id DESC LIMIT 5
    `),
    itemLinks.adStarts(),
  ]);
  return { opens, daily, top, ads };
}));

// Sample listings (example iPhones with typical prices): add or remove them all at once
admin.post('/samples', route(() => samples.addSamples()));
admin.delete('/samples', route(() => samples.removeSamples()));

admin.get('/meta', route(() => ({ cities: CITIES, reasons: COMPLAINT_REASONS })));

admin.post('/upload', uploadFields, route((req) => storeUpload(req)));

const ADMIN_SHOP_SQL = `
  SELECT s.*, u.first_name AS owner_name, u.username AS owner_username,
    (SELECT COUNT(*) FROM products p WHERE p.shop_id = s.id AND p.status = 'active') AS listings
  FROM shops s LEFT JOIN users u ON u.id = s.owner_id`;

admin.get('/shops', route((req) => {
  const { values, add } = params();
  const where = [];
  if (['active', 'disabled'].includes(req.query.status)) where.push(`s.status = ${add(req.query.status)}`);
  if (req.query.status === 'unlinked') where.push('s.owner_id IS NULL AND NOT s.is_sample');
  if (req.query.q) {
    const like = add(`%${text(req.query.q, 80)}%`);
    where.push(`(s.name ILIKE ${like} OR s.phone ILIKE ${like} OR s.telegram ILIKE ${like} OR u.username ILIKE ${like} OR s.city ILIKE ${like} OR s.claim_code ILIKE ${like})`);
  }
  return db.all(`${ADMIN_SHOP_SQL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY s.id DESC`, values);
}));

admin.get('/shops/:id', route(async (req) => {
  const shop = await db.one(`${ADMIN_SHOP_SQL} WHERE s.id = $1`, [Number(req.params.id) || 0]);
  if (!shop) fail(404, 'Shop not found.');
  const [products, offerStats] = await Promise.all([
    db.all('SELECT * FROM products WHERE shop_id = $1 ORDER BY id DESC', [shop.id]),
    db.one(`SELECT (SELECT COUNT(*) FROM offer_views WHERE shop_id = $1) AS numbers,
      (SELECT COUNT(*) FROM complaints WHERE shop_id = $1) AS complaints`, [shop.id]),
  ]);
  return { shop, products, offerStats };
}));

// Register a new shop. It is live right away.
admin.post('/shops', route(async (req) => {
  const s = readShopBody(req.body);
  if (s.telegram && await db.one('SELECT 1 FROM shops WHERE lower(telegram) = lower($1)', [s.telegram])) {
    fail(409, `@${s.telegram} already has a shop.`);
  }
  const row = await db.one(`
    INSERT INTO shops (claim_code, name, description, phone, telegram, city, logo, status)
    VALUES ($1, $2, $3, $4, $5, $6, $7, 'active') RETURNING id
  `, [await db.newClaimCode(), s.name, s.description, s.phone, s.telegram, s.city, s.logo]);
  // If that Telegram user already opened Waga, link the shop to them now
  const existing = s.telegram && await db.one('SELECT id, username FROM users WHERE lower(username) = lower($1)', [s.telegram]);
  if (existing) await db.linkShopByUsername(existing.id, existing.username);
  return { id: row.id };
}));

admin.put('/shops/:id', route(async (req) => {
  const shop = await db.one('SELECT id FROM shops WHERE id = $1', [Number(req.params.id) || 0]);
  if (!shop) fail(404, 'Shop not found.');
  await updateShop(shop.id, readShopBody(req.body));
  return { id: shop.id };
}));

// Disconnect the Telegram account (e.g. wrong person). The shop gets a new code.
admin.post('/shops/:id/unlink', route(async (req) => {
  const n = await db.run('UPDATE shops SET owner_id = NULL, claim_code = $1 WHERE id = $2', [await db.newClaimCode(), Number(req.params.id) || 0]);
  if (!n) fail(404, 'Shop not found.');
  return { ok: true };
}));

admin.patch('/shops/:id', route(async (req) => {
  const status = req.body.status;
  if (!['active', 'disabled'].includes(status)) fail(400, 'Unknown status.');
  const shop = await db.one('SELECT * FROM shops WHERE id = $1', [Number(req.params.id) || 0]);
  if (!shop) fail(404, 'Shop not found.');
  await db.run('UPDATE shops SET status = $1 WHERE id = $2', [status, shop.id]);
  if (shop.status !== status && shop.owner_id) {
    notify(
      shop.owner_id,
      status === 'active'
        ? `✅ <b>${htmlEsc(shop.name)}</b> is now live on Waga. Buyers can see your items.`
        : `⛔️ <b>${htmlEsc(shop.name)}</b> has been deactivated. Your items are hidden from buyers. Please contact Waga support.`,
    );
  }
  return { status };
}));

admin.get('/products', route((req) => {
  const { values, add } = params();
  const where = [];
  if (['active', 'sold', 'hidden'].includes(req.query.status)) where.push(`p.status = ${add(req.query.status)}`);
  if (CATALOG[req.query.category]) where.push(`p.category = ${add(req.query.category)}`);
  if (req.query.q) {
    const like = add(`%${text(req.query.q, 80)}%`);
    where.push(`(p.title ILIKE ${like} OR s.name ILIKE ${like} OR p.brand ILIKE ${like})`);
  }
  return db.all(`
    SELECT p.*, s.name AS shop_name, s.status AS shop_status
    FROM products p JOIN shops s ON s.id = p.shop_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ${req.query.sort === 'views' ? 'p.views DESC, p.id DESC' : 'p.id DESC'} LIMIT 300
  `, values);
}));

// Edit an item (admin): title, price, description and photos. Photos may be ones the item already had,
// or new uploads. Anything not sent is left as it is.
admin.put('/products/:id', route(async (req) => {
  const p = await db.one('SELECT id, title, price, description, images FROM products WHERE id = $1', [Number(req.params.id) || 0]);
  if (!p) fail(404, 'Item not found.');
  const b = req.body;
  const title = b.title === undefined ? p.title : text(b.title, 80);
  if (title.length < 3) fail(400, 'Please enter a title (at least 3 letters).');
  const price = b.price === undefined ? p.price : Math.round(Number(String(b.price).replace(/[,\s]/g, '')));
  if (!(price > 0) || price > 10_000_000) fail(400, 'Please enter a valid price in Birr.');
  const description = b.description === undefined ? p.description : text(b.description, 2000);
  let images = p.images;
  if (b.images !== undefined) {
    const current = new Set(p.images);
    images = [...new Set(Array.isArray(b.images) ? b.images : [])].filter((u) => current.has(u) || isUpload(u)).slice(0, 6);
    if (!images.length) fail(400, 'Please keep at least one photo.');
  }
  await db.run('UPDATE products SET title = $1, price = $2, description = $3, images = $4 WHERE id = $5',
    [title, price, description, JSON.stringify(images), p.id]);
  return { title, price, description, images };
}));

admin.patch('/products/:id', route(async (req) => {
  const status = req.body.status === 'hidden' ? 'hidden' : 'active';
  const n = await db.run('UPDATE products SET status = $1 WHERE id = $2', [status, Number(req.params.id) || 0]);
  if (!n) fail(404, 'Item not found.');
  return { status };
}));

admin.delete('/products/:id', route(async (req) => {
  await db.run('DELETE FROM products WHERE id = $1', [Number(req.params.id) || 0]);
  return { ok: true };
}));

// ── Admin: offers and complaints ─────────────────────────────
const ADMIN_OFFER_SQL = `
  SELECT o.*, CASE WHEN o.status = 'open' AND o.deadline > now() THEN 'open' ELSE 'closed' END AS status,
    u.username, u.offers_blocked AS shopper_blocked,
    (SELECT COUNT(*) FROM offer_views v WHERE v.offer_id = o.id) AS sellers,
    (SELECT COUNT(*) FROM complaints c WHERE c.offer_id = o.id AND c.status = 'open') AS open_complaints
  FROM offers o JOIN users u ON u.id = o.user_id`;

// Search finds the shopper (name, phone in any spelling, @username), the item, or a seller who opened the number
admin.get('/offers', route((req) => {
  const { values, add } = params();
  const where = [];
  const st = req.query.status;
  if (st === 'open') where.push(`o.status = 'open' AND o.deadline > now()`);
  if (st === 'closed') where.push(`(o.status = 'closed' OR o.deadline <= now())`);
  if (st === 'complaints') where.push(`EXISTS (SELECT 1 FROM complaints c WHERE c.offer_id = o.id AND c.status = 'open')`);
  if (req.query.q) {
    const q = text(req.query.q, 80);
    const like = add(`%${q.replace(/^@/, '')}%`);
    const digits = q.replace(/\D/g, '').replace(/^(251|0)/, ''); // 0911… and +251 911… are the same number
    where.push(`(o.name ILIKE ${like} OR u.username ILIKE ${like} OR o.title ILIKE ${like}
      OR EXISTS (SELECT 1 FROM offer_views v WHERE v.offer_id = o.id AND v.shop_name ILIKE ${like})
      ${digits.length >= 4 ? `OR o.phone LIKE ${add(`%${digits}%`)}` : ''})`);
  }
  return db.all(`${ADMIN_OFFER_SQL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY EXISTS (SELECT 1 FROM complaints c WHERE c.offer_id = o.id AND c.status = 'open') DESC, o.id DESC LIMIT 200`, values);
}));

const adminOffer = async (id) => (await db.one(`${ADMIN_OFFER_SQL} WHERE o.id = $1`, [Number(id) || 0])) || fail(404, 'Offer not found.');

admin.get('/offers/:id', route(async (req) => {
  const offer = await adminOffer(req.params.id);
  const [sellers, complaints, shopper] = await Promise.all([
    db.all(`
      SELECT v.shop_id, v.shop_name, v.times, v.first_at, v.last_at, s.phone, s.telegram, s.logo, s.status, s.offers_blocked,
        (SELECT COUNT(*) FROM complaints c WHERE c.shop_id = v.shop_id) AS complaints
      FROM offer_views v LEFT JOIN shops s ON s.id = v.shop_id WHERE v.offer_id = $1 ORDER BY v.first_at
    `, [offer.id]),
    db.all('SELECT * FROM complaints WHERE offer_id = $1 ORDER BY status, id DESC', [offer.id]),
    db.one(`SELECT COUNT(*) AS offers,
      (SELECT COUNT(*) FROM complaints c JOIN offers x ON x.id = c.offer_id WHERE x.user_id = $1) AS complaints
      FROM offers WHERE user_id = $1`, [offer.user_id]),
  ]);
  return { offer, sellers, complaints, shopper };
}));

admin.post('/offers/:id/close', route(async (req) => {
  await offers.closeOffer((await adminOffer(req.params.id)).id, 'admin');
  return { ok: true };
}));

admin.post('/offers/:id/complaints', route(async (req) => {
  await addComplaint(await adminOffer(req.params.id), req.body, true);
  return { ok: true };
}));

const getComplaint = async (id) => (await db.one(`
  SELECT c.*, o.user_id, o.title, o.name FROM complaints c JOIN offers o ON o.id = c.offer_id WHERE c.id = $1
`, [Number(id) || 0])) || fail(404, 'Complaint not found.');

// The bot tells the seller about the complaint (without saying what the shopper wrote)
admin.post('/complaints/:id/warn', route(async (req) => {
  const c = await getComplaint(req.params.id);
  const shop = await db.one('SELECT name, owner_id FROM shops WHERE id = $1', [c.shop_id]);
  if (!shop || !shop.owner_id) fail(400, 'This shop is not linked to a Telegram account. Please call them.');
  const sent = await notify(shop.owner_id, `⚠️ <b>A message from Waga</b>\nA shopper complained about <b>${htmlEsc(shop.name)}</b>: `
    + `${htmlEsc(COMPLAINT_REASONS[c.reason] || 'a problem')} (offer for ${htmlEsc(c.title)}).\n\n`
    + 'Please be fair and polite to shoppers. If it happens again, your shop may lose access to offers.');
  if (!sent) fail(502, 'Telegram could not deliver the warning. Please call the seller.');
  await db.run('UPDATE complaints SET warned_at = now() WHERE id = $1', [c.id]);
  return { ok: true };
}));

admin.patch('/complaints/:id', route(async (req) => {
  const c = await getComplaint(req.params.id);
  const status = req.body.status === 'resolved' ? 'resolved' : 'open';
  await db.run(`UPDATE complaints SET status = $1, admin_note = $2, resolved_at = CASE WHEN $1 = 'resolved' THEN now() END WHERE id = $3`,
    [status, text(req.body.note ?? c.admin_note, 1000), c.id]);
  if (status === 'resolved' && c.status !== 'resolved') {
    notify(c.user_id, `✅ Waga has dealt with your complaint about <b>${htmlEsc(c.shop_name)}</b>. Thank you for telling us.`, false);
  }
  return { status };
}));

// Blocked shops can't open numbers; blocked shoppers can't send offers (and their open ones are removed)
admin.patch('/shops/:id/offers', route(async (req) => {
  const n = await db.run('UPDATE shops SET offers_blocked = $1 WHERE id = $2', [req.body.blocked === true, Number(req.params.id) || 0]);
  if (!n) fail(404, 'Shop not found.');
  return { blocked: req.body.blocked === true };
}));
admin.patch('/shoppers/:id', route(async (req) => {
  const id = Number(req.params.id) || 0;
  const blocked = req.body.blocked === true;
  if (!(await db.run('UPDATE users SET offers_blocked = $1 WHERE id = $2', [blocked, id]))) fail(404, 'Shopper not found.');
  if (blocked) for (const o of await db.all(`SELECT id FROM offers WHERE user_id = $1 AND status = 'open'`, [id])) await offers.closeOffer(o.id, 'admin');
  return { blocked };
}));

// The sellers channel
admin.get('/channel', route(() => offers.channelStatus()));
admin.post('/channel', route(async (req) => {
  const problem = await offers.connectChannel(Number(req.body.id) || 0);
  if (problem) fail(400, problem);
  return offers.channelStatus();
}));
admin.delete('/channel', route(async () => {
  await offers.disconnectChannel();
  return offers.channelStatus();
}));

// ── Wiring ───────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/api/admin', admin);
app.use('/api', api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

app.get('/uploads/:name', route(async (req, res) => {
  const m = /^[a-f0-9]{24}(?:-t)?\.(jpg|png|webp|svg)$/.exec(req.params.name);
  const file = m && await storage.readFile(req.params.name);
  if (!file) return res.status(404).end();
  res.set('Content-Type', TYPES[m[1]]);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'");
  res.end(file);
}));

// Telegram's Mini App script, served from Waga itself: phones skip a separate (often slow)
// connection to telegram.org. A fresh copy is fetched at start and every 6 hours; until the
// first copy arrives, phones are sent to telegram.org as before.
const TG_SCRIPT_URL = 'https://telegram.org/js/telegram-web-app.js';
let tgScript = null;
async function refreshTgScript() {
  try {
    const r = await fetch(TG_SCRIPT_URL, { signal: AbortSignal.timeout(15000) });
    const body = r.ok ? await r.text() : '';
    if (body.includes('WebApp')) tgScript = body;
  } catch (err) {
    console.warn('Could not fetch the Telegram script:', err.message);
  }
}
refreshTgScript();
setInterval(refreshTgScript, 6 * 3600 * 1000).unref();
app.get('/tg.js', (_req, res) => {
  if (!tgScript) return res.set('Cache-Control', 'no-store').redirect(302, TG_SCRIPT_URL);
  res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
  res.type('application/javascript').send(tgScript);
});
app.use('/assets', express.static(path.join(ROOT, 'public/assets'), { maxAge: '7d' }));

// Pages: always fresh. Their script and style links carry a version (?v=hash of the file),
// so phones keep those files cached for a year and fetch them again only when they change.
const PROD = process.env.NODE_ENV === 'production';
const pageCache = {};
function versionedPage(dir) {
  if (PROD && pageCache[dir]) return pageCache[dir];
  const folder = path.join(ROOT, 'public', dir);
  const html = fs.readFileSync(path.join(folder, 'index.html'), 'utf8')
    .replace(/(href|src)="([\w-]+\.(?:css|js))"/g, (all, attr, file) => {
      const full = path.join(folder, file);
      if (!fs.existsSync(full)) return all;
      const v = crypto.createHash('md5').update(fs.readFileSync(full)).digest('hex').slice(0, 10);
      return `${attr}="${file}?v=${v}"`;
    });
  pageCache[dir] = html;
  return html;
}
const sendPage = (dir) => (_req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(versionedPage(dir));
};
const longCacheIfVersioned = (res) => {
  if (res.req.query.v) res.set('Cache-Control', 'public, max-age=31536000, immutable');
};
// Express treats /admin and /admin/ alike, so check the real path: the page needs the
// trailing slash for its relative links (admin.css, admin.js) to work.
app.get(['/admin', '/admin/index.html'], (req, res, next) => {
  const pathOnly = req.originalUrl.split('?')[0];
  if (pathOnly === '/admin') return res.set('Cache-Control', 'no-store').redirect(302, '/admin/');
  return sendPage('admin')(req, res, next);
});
app.get(['/', '/index.html'], sendPage('app'));
app.use('/admin', express.static(path.join(ROOT, 'public/admin'), { setHeaders: longCacheIfVersioned }));
app.use('/', express.static(path.join(ROOT, 'public/app'), { setHeaders: longCacheIfVersioned }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: 'That photo is too large (max 6 MB).' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

// Load the photos of listed items into memory at start (small copies first), so even the
// first phone to open an item gets its photo at once instead of waiting for the bucket.
async function warmPhotos() {
  try {
    const rows = await db.all(`SELECT p.images FROM products p JOIN shops s ON s.id = p.shop_id
      WHERE p.status = 'active' AND s.status = 'active' ORDER BY p.id DESC LIMIT 400`);
    const full = rows.flatMap((r) => r.images || []).map((u) => /^\/uploads\/([\w-]+\.\w+)$/.exec(u)?.[1]).filter(Boolean);
    const small = full.filter((n) => /^[a-f0-9]{24}\.(jpg|png|webp)$/.test(n)).map((n) => n.replace(/\.(\w+)$/, '-t.$1'));
    const queue = [...small, ...full];
    const started = Date.now();
    let loaded = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let name; (name = queue.shift());) {
        if (await storage.readFile(name).catch(() => null)) loaded++;
      }
    }));
    console.log(`Photos ready in memory: ${loaded} files in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  } catch (err) {
    console.warn('Could not pre-load photos:', err.message);
  }
}

db.ready
  .then(() => samples.removeOldNotes())
  .then(() => samples.switchPhones())
  .then(() => samples.raisePhonePrices())
  .then(() => samples.addLaterPhones())
  .then(() => samples.changePhonePrices())
  .then(() => offers.start())
  .then(() => {
    app.listen(config.PORT, '0.0.0.0', () => {
      console.log(`Waga is running → http://localhost:${config.PORT}  (admin: /admin)`);
      console.log(`Database: ${db.usingServer ? 'PostgreSQL server' : 'built-in (local files)'} · Photos: ${storage.mode}`);
      if (process.env.NODE_ENV === 'production') {
        if (!db.usingServer) console.warn('⚠️  No DATABASE_URL: shops and items will be LOST on the next deploy. Connect a database.');
        if (storage.mode === 'local folder') console.warn('⚠️  No bucket connected: photos will be LOST on the next deploy. Connect a bucket.');
        if (config.DEV_MODE) console.warn('⚠️  DEV_MODE is on in production. Turn it off.');
      }
      if (config.DEV_MODE) console.log('DEV_MODE is on: the app works in a normal browser with a test user.');
      if (!config.ADMIN_PASSWORD) console.warn('ADMIN_PASSWORD is empty — the admin console is locked until you set it.');
      startBot({ ...offers.botHandlers, itemStart: itemLinks.startMessage }).catch((err) => console.error('Bot stopped:', err));
      warmPhotos();
    });
  })
  .catch((err) => {
    console.error('Could not prepare the database:', err.message);
    process.exit(1);
  });
