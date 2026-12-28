const crypto = require('crypto');
const db = require('./db');
const { BOT_TOKEN, DEV_MODE, ADMIN_PASSWORD, SESSION_SECRET } = require('./config');

const MAX_AGE_SECONDS = 24 * 60 * 60;

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Checks text Telegram signed for this bot (initData, or a contact shared from the Mini App).
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 * Returns its fields, or null if it is missing, forged or expired.
 */
function checkSigned(signed) {
  if (!signed || !BOT_TOKEN) return null;
  const params = new URLSearchParams(String(signed));
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const expected = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
  if (!safeEqual(expected, hash)) return null;

  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE_SECONDS) return null;
  return params;
}

/** The Telegram user who opened the Mini App, or null. */
function verifyInitData(initData) {
  const params = checkSigned(initData);
  try {
    return params && JSON.parse(params.get('user'));
  } catch {
    return null;
  }
}

/** The phone number this user just shared in the Mini App, or '' if Telegram didn't confirm it is theirs. */
function verifySharedPhone(response, userId) {
  const params = checkSigned(response);
  try {
    const c = params && JSON.parse(params.get('contact'));
    return c && c.user_id === userId ? cleanPhone(c.phone_number) : '';
  } catch {
    return '';
  }
}

// Telegram gives full numbers, sometimes without the "+"
function cleanPhone(v) {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.length >= 9 ? `+${digits}` : '';
}

const saveVerifiedPhone = (userId, phone) =>
  db.run('UPDATE users SET phone = $1, phone_verified_at = now() WHERE id = $2', [phone, userId]);

// Save each user at most every few minutes, not on every request
const recentlySaved = new Map();
const SAVE_EVERY_MS = 5 * 60 * 1000;

async function saveUser(u) {
  const key = `${u.id}:${u.username || ''}`;
  if (Date.now() - (recentlySaved.get(key) || 0) < SAVE_EVERY_MS) return;
  await db.run(`
    INSERT INTO users (id, first_name, last_name, username, photo_url)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (id) DO UPDATE SET
      first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name,
      username = EXCLUDED.username, photo_url = EXCLUDED.photo_url, last_seen = now()
  `, [u.id, u.first_name || '', u.last_name || '', u.username || '', u.photo_url || '']);
  await db.linkShopByUsername(u.id, u.username);
  recentlySaved.set(key, Date.now());
  if (recentlySaved.size > 20000) recentlySaved.clear();
}

/** Express middleware: sets req.user from Telegram (or a test user in DEV_MODE). */
async function telegramUser(req, _res, next) {
  try {
    let tgUser = verifyInitData(req.get('X-Telegram-Init-Data'));
    if (!tgUser && DEV_MODE) {
      const id = Number(req.get('X-Dev-User')) || 1001;
      tgUser = { id, first_name: `Test user ${id}`, username: `test${id}` };
    }
    if (tgUser) {
      await saveUser(tgUser);
      req.user = { id: tgUser.id, first_name: tgUser.first_name, username: tgUser.username || '' };
    }
    next();
  } catch (err) {
    next(err);
  }
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please open Waga from Telegram.' });
  next();
}

// ── Admin sessions ───────────────────────────────────────────
function signAdminToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + 7 * 24 * 3600 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function checkAdminToken(token) {
  if (!token) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!safeEqual(expected, sig)) return false;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now();
  } catch {
    return false;
  }
}

function checkAdminPassword(password) {
  return Boolean(ADMIN_PASSWORD) && safeEqual(password || '', ADMIN_PASSWORD);
}

function requireAdmin(req, res, next) {
  const token = (req.get('Authorization') || '').replace(/^Bearer /, '');
  if (!checkAdminToken(token)) return res.status(401).json({ error: 'Please sign in again.' });
  next();
}

module.exports = {
  telegramUser, requireUser, requireAdmin, signAdminToken, checkAdminPassword,
  verifySharedPhone, cleanPhone, saveVerifiedPhone,
};
