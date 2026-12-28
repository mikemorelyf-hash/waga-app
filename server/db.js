// Database: PostgreSQL.
//  • Online (AletCloud): set DATABASE_URL — the managed database injects it when connected to the app.
//  • On your computer: no setup needed — an embedded Postgres (PGlite) keeps its files in DATA_DIR/pg.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('./config');

const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DB_URL || '';

let rawQuery;
let rawExec;
if (DATABASE_URL) {
  const { Pool, types } = require('pg');
  types.setTypeParser(20, (v) => Number(v)); // BIGINT (Telegram ids, counts) as numbers
  const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
  const pool = new Pool({ connectionString: DATABASE_URL, max: 8, ssl });
  pool.on('error', (err) => console.error('Database connection error:', err.message));
  rawQuery = (sql, params) => pool.query(sql, params);
  rawExec = (sql) => pool.query(sql);
} else {
  const { PGlite } = require('@electric-sql/pglite');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const lite = new PGlite(path.join(DATA_DIR, 'pg'), { parsers: { 20: (v) => Number(v) } });
  rawQuery = (sql, params) => lite.query(sql, params);
  rawExec = (sql) => lite.exec(sql);
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id          BIGINT PRIMARY KEY,                 -- Telegram user id
    first_name  TEXT NOT NULL DEFAULT '',
    last_name   TEXT NOT NULL DEFAULT '',
    username    TEXT NOT NULL DEFAULT '',
    photo_url   TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen   TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS shops (
    id          SERIAL PRIMARY KEY,
    owner_id    BIGINT UNIQUE REFERENCES users(id),  -- empty until the owner opens Waga
    claim_code  TEXT NOT NULL UNIQUE,               -- code the owner can enter to link the shop
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    phone       TEXT NOT NULL DEFAULT '',
    telegram    TEXT NOT NULL DEFAULT '',
    city        TEXT NOT NULL DEFAULT '',
    logo        TEXT,
    status      TEXT NOT NULL DEFAULT 'active',     -- active | disabled
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS products (
    id          SERIAL PRIMARY KEY,
    shop_id     INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    price       INTEGER NOT NULL,
    category    TEXT NOT NULL,                      -- clothing | phones
    subcategory TEXT NOT NULL DEFAULT '',
    condition   TEXT NOT NULL DEFAULT 'new',        -- new | used
    brand       TEXT NOT NULL DEFAULT '',
    sizes       JSONB NOT NULL DEFAULT '[]',
    description TEXT NOT NULL DEFAULT '',
    images      JSONB NOT NULL DEFAULT '[]',        -- ["/uploads/....jpg", ...]
    status      TEXT NOT NULL DEFAULT 'active',     -- active | sold | hidden (hidden = removed by admin)
    views       INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id     BIGINT NOT NULL REFERENCES users(id),
    product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, product_id)
  );

  CREATE INDEX IF NOT EXISTS idx_products_shop ON products(shop_id);
  CREATE INDEX IF NOT EXISTS idx_products_list ON products(status, category, id DESC);
  CREATE INDEX IF NOT EXISTS idx_shops_telegram ON shops(lower(telegram));

  -- Sample shop (example listings, no real seller)
  ALTER TABLE shops ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT false;

  -- Phone number a customer chose to share (sent to sellers they contact)
  ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';

  -- Set only when Telegram itself confirmed the number is this person's own
  ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;
  -- Blocked by the admin: this shopper can't send offers / this shop can't open shoppers' numbers
  ALTER TABLE users ADD COLUMN IF NOT EXISTS offers_blocked BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE shops ADD COLUMN IF NOT EXISTS offers_blocked BOOLEAN NOT NULL DEFAULT false;

  -- Offers: a shopper names a price, condition and deadline for an item, and the bot posts it in
  -- the private sellers channel until the deadline (see offers.js). Item and shopper details are
  -- copied here, so a complaint can still be checked after either of them changes.
  CREATE TABLE IF NOT EXISTS offers (
    id            SERIAL PRIMARY KEY,
    user_id       BIGINT NOT NULL REFERENCES users(id),
    product_id    INTEGER REFERENCES products(id) ON DELETE SET NULL,
    title         TEXT NOT NULL,
    image         TEXT NOT NULL DEFAULT '',
    list_price    INTEGER NOT NULL,
    price         INTEGER NOT NULL,                   -- what the shopper offers
    condition     TEXT NOT NULL,                      -- new | used
    deadline      TIMESTAMPTZ NOT NULL,
    name          TEXT NOT NULL,
    phone         TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'open',       -- open | closed
    closed_reason TEXT NOT NULL DEFAULT '',           -- deadline | shopper | admin
    chat_id       BIGINT,                             -- where the post is (empty until it is posted)
    message_id    BIGINT,
    has_photo     BOOLEAN NOT NULL DEFAULT false,
    post_gone     BOOLEAN NOT NULL DEFAULT false,     -- the post was removed after closing
    post_error    TEXT NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at     TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_offers_status ON offers(status, deadline);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_offers_one_open ON offers(user_id, product_id) WHERE status = 'open';

  -- Which seller opened which shopper's number, and when
  CREATE TABLE IF NOT EXISTS offer_views (
    offer_id      INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    user_id       BIGINT NOT NULL,                    -- the seller's Telegram id
    shop_id       INTEGER REFERENCES shops(id) ON DELETE SET NULL,
    shop_name     TEXT NOT NULL,
    times         INTEGER NOT NULL DEFAULT 1,
    dm_message_id BIGINT,                             -- the bot's private message with the number
    first_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (offer_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS complaints (
    id            SERIAL PRIMARY KEY,
    offer_id      INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    shop_id       INTEGER REFERENCES shops(id) ON DELETE SET NULL,
    shop_name     TEXT NOT NULL,
    reason        TEXT NOT NULL,                      -- see COMPLAINT_REASONS in config.js
    note          TEXT NOT NULL DEFAULT '',           -- what the shopper said
    by_admin      BOOLEAN NOT NULL DEFAULT false,     -- written down by the admin (e.g. a phone call)
    status        TEXT NOT NULL DEFAULT 'open',       -- open | resolved
    admin_note    TEXT NOT NULL DEFAULT '',
    warned_at     TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at   TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_complaints_offer ON complaints(offer_id);

  -- Channels where the bot is an admin. Anyone can add a bot to a channel, so none is used
  -- until the Waga admin picks it in the console (kept in settings as sellers_channel).
  CREATE TABLE IF NOT EXISTS bot_channels (
    chat_id       BIGINT PRIMARY KEY,
    title         TEXT NOT NULL DEFAULT '',
    added_by      TEXT NOT NULL DEFAULT '',
    seen_at       TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS settings (
    key           TEXT PRIMARY KEY,
    value         JSONB NOT NULL
  );

  -- One-time data changes that have already run (by name)
  CREATE TABLE IF NOT EXISTS done_steps (
    name        TEXT PRIMARY KEY,
    done_at     TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- Who opened the app on which day (Ethiopia time): one row per person per day,
  -- "opens" counts how many times they opened it that day
  CREATE TABLE IF NOT EXISTS app_opens (
    day         DATE NOT NULL,
    user_id     BIGINT NOT NULL,
    opens       INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (day, user_id)
  );
  -- Who pressed Start in the bot: source is the ad ("ad103") or '', product_id the item the
  -- link was for or 0
  CREATE TABLE IF NOT EXISTS bot_starts (
    day         DATE NOT NULL,
    source      TEXT NOT NULL,
    product_id  INTEGER NOT NULL,
    user_id     BIGINT NOT NULL,
    starts      INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (day, source, product_id, user_id)
  );
  -- Days we already know about from before counting started (first and last visit)
  INSERT INTO app_opens (day, user_id)
    SELECT ((created_at AT TIME ZONE 'UTC') + interval '3 hours')::date, id FROM users
    UNION SELECT ((last_seen AT TIME ZONE 'UTC') + interval '3 hours')::date, id FROM users
  ON CONFLICT DO NOTHING;
`;

// Today's date in Ethiopia (UTC+3), for SQL
const TODAY = "((now() AT TIME ZONE 'UTC') + interval '3 hours')::date";

const db = {
  usingServer: Boolean(DATABASE_URL),
  ready: rawExec(SCHEMA),
  query: (sql, params = []) => rawQuery(sql, params),
  async one(sql, params) { return (await rawQuery(sql, params || [])).rows[0]; },
  async all(sql, params) { return (await rawQuery(sql, params || [])).rows; },
  async run(sql, params) {
    const r = await rawQuery(sql, params || []);
    return r.rowCount ?? r.affectedRows ?? 0;
  },
  exec: (sql) => rawExec(sql),

  // Short, easy-to-read code (no 0/O or 1/I) the admin gives to a shop owner
  async newClaimCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
      const code = Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join('');
      if (!(await db.one('SELECT 1 FROM shops WHERE claim_code = $1', [code]))) return code;
    }
  },

  today: TODAY,

  // Counts one app open for this person today
  recordOpen(userId) {
    return db.run(`
      INSERT INTO app_opens (day, user_id) VALUES (${TODAY}, $1)
      ON CONFLICT (day, user_id) DO UPDATE SET opens = app_opens.opens + 1
    `, [userId]);
  },

  // Links a Telegram user to the shop the admin registered for their @username
  async linkShopByUsername(userId, username) {
    if (!username) return;
    await db.run(`
      UPDATE shops SET owner_id = $1
      WHERE owner_id IS NULL AND NOT is_sample AND lower(telegram) = lower($2)
        AND NOT EXISTS (SELECT 1 FROM shops WHERE owner_id = $1)
    `, [userId, username]);
  },
};

module.exports = db;
