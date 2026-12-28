// Offers: what shoppers are willing to pay, sent to the private sellers channel.
//  • a shopper with a verified phone names a price, condition and deadline for an item
//  • the bot posts it in the channel; the post has the shopper's name but not their number
//  • "Show phone" gives the number to sellers with an active Waga shop only, and is written down
//    (offer_views), so the admin can see who had a number when a shopper complains
//  • at the deadline the post is removed and the number can't be opened any more
const db = require('./db');
const { PUBLIC_URL, APP_LINK, CONDITIONS } = require('./config');
const telegram = require('./telegram');

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const birr = (n) => `ETB ${Number(n).toLocaleString('en-US')}`;
// A deadline is the end of a day in Ethiopia; show that day ("Fri 11 Dec")
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', weekday: 'short', day: 'numeric', month: 'short' });
const lastDay = (deadline) => DAY.format(new Date(new Date(deadline).getTime() - 1000)).replace(',', '');

// Calls Telegram and never throws. later: true means it may work if tried again (no connection,
// too many messages, Telegram is down); otherwise trying again won't help.
async function call(method, body) {
  try {
    const r = await telegram.api(method, body);
    if (r.ok) return { ok: true, result: r.result };
    const code = r.error_code || 0;
    return { ok: false, later: code === 429 || code >= 500, error: r.description || `Telegram error ${code}` };
  } catch (err) {
    return { ok: false, later: true, error: err.message };
  }
}

// ── The sellers channel ──────────────────────────────────────
let channel = null; // { id, title, link }
async function loadChannel() {
  const row = await db.one(`SELECT value FROM settings WHERE key = 'sellers_channel'`);
  channel = row ? row.value : null;
}
const getChannel = () => channel;

// What the bot must be allowed to do there: [Telegram's name, name shown to the admin]
const RIGHTS = [
  ['can_post_messages', 'Post messages'],
  ['can_delete_messages', 'Delete messages'],
  ['can_invite_users', 'Add subscribers / invite users'],
];
async function missingRights(chatId) {
  const me = telegram.botInfo();
  if (!me) return { error: 'The bot is not running yet.' };
  const r = await call('getChatMember', { chat_id: chatId, user_id: me.id });
  if (!r.ok) return { error: r.error };
  if (r.result.status !== 'administrator') return { missing: RIGHTS.map(([, label]) => label) };
  return { missing: RIGHTS.filter(([right]) => !r.result[right]).map(([, label]) => label) };
}

// For the admin console: the channel in use, or the ones the bot was added to
async function channelStatus() {
  const me = telegram.botInfo();
  const out = { bot: me ? me.username : '', channel, missing: [], error: '', choices: [] };
  if (channel) {
    const r = await missingRights(channel.id);
    out.missing = r.missing || [];
    out.error = r.error || '';
  } else {
    out.choices = await db.all('SELECT chat_id AS id, title, added_by FROM bot_channels ORDER BY seen_at DESC LIMIT 10');
  }
  return out;
}

// Returns an error text, or '' when the channel is connected
async function connectChannel(id) {
  const c = await db.one('SELECT chat_id AS id, title FROM bot_channels WHERE chat_id = $1', [id]);
  if (!c) return 'The bot is not in that channel.';
  const r = await missingRights(c.id);
  if (r.error) return `Telegram said: ${r.error}`;
  if (r.missing.length) return `Give the bot these admin rights in the channel first: ${r.missing.join(', ')}.`;
  // Everyone who uses this link has to be let in by the bot (see joinRequest)
  const link = await call('createChatInviteLink', { chat_id: c.id, name: 'Waga shops', creates_join_request: true });
  if (!link.ok) return `Telegram said: ${link.error}`;
  const value = { id: c.id, title: c.title, link: link.result.invite_link };
  await db.run(`INSERT INTO settings (key, value) VALUES ('sellers_channel', $1)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(value)]);
  channel = value;
  return '';
}

async function disconnectChannel() {
  await db.run(`DELETE FROM settings WHERE key = 'sellers_channel'`);
  channel = null;
}

// The bot was added to or removed from a channel, or saw a post in one
async function botChannel(chat, isAdmin, from) {
  if (chat.type !== 'channel') return;
  if (!isAdmin) { await db.run('DELETE FROM bot_channels WHERE chat_id = $1', [chat.id]); return; }
  const by = from ? [from.first_name, from.last_name].filter(Boolean).join(' ') + (from.username ? ` (@${from.username})` : '') : '';
  await db.run(`
    INSERT INTO bot_channels (chat_id, title, added_by) VALUES ($1, $2, $3)
    ON CONFLICT (chat_id) DO UPDATE SET title = EXCLUDED.title, seen_at = now(),
      added_by = COALESCE(NULLIF(EXCLUDED.added_by, ''), bot_channels.added_by)
  `, [chat.id, chat.title || '', by]);
}

// ── Sellers ──────────────────────────────────────────────────
// The active shop of this Telegram user, or why they can't use offers. A shop registered for their
// @username is linked to them here too, so they don't have to open Waga first.
async function sellerShop(from) {
  await db.run(`
    INSERT INTO users (id, first_name, last_name, username) VALUES ($1, $2, $3, $4)
    ON CONFLICT (id) DO UPDATE SET first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, username = EXCLUDED.username
  `, [from.id, from.first_name || '', from.last_name || '', from.username || '']);
  await db.linkShopByUsername(from.id, from.username);
  const shop = await db.one('SELECT id, name, status, offers_blocked FROM shops WHERE owner_id = $1 AND NOT is_sample', [from.id]);
  if (!shop) return { no: 'You don\'t have a shop on Waga yet. Contact Waga to open one for free.' };
  if (shop.status !== 'active') return { no: 'Your shop is deactivated. Please contact Waga support.' };
  if (shop.offers_blocked) return { no: 'Your shop can\'t see offers right now. Please contact Waga support.' };
  return { shop };
}

// Someone asked to join the channel: only active shops are let in
async function joinRequest(req) {
  if (!channel || req.chat.id !== channel.id) return;
  const { shop, no } = await sellerShop(req.from);
  const r = await call(shop ? 'approveChatJoinRequest' : 'declineChatJoinRequest', { chat_id: req.chat.id, user_id: req.from.id });
  if (!r.ok) console.warn(`Join request of ${req.from.id} not answered: ${r.error}`);
  await call('sendMessage', {
    chat_id: req.user_chat_id || req.from.id,
    parse_mode: 'HTML',
    text: shop
      ? `✅ Welcome! <b>${esc(shop.name)}</b> is now in the Waga sellers channel. When a shopper's offer suits you, tap <b>Show phone</b> and call them.`
      : `⛔️ The sellers channel is only for shops on Waga. ${esc(no)}`,
  });
}

// ── Posting and removing ─────────────────────────────────────
const details = (o) => [
  `<b>${esc(o.title)}</b>`,
  `💰 Offers <b>${birr(o.price)}</b> (price on Waga: ${birr(o.list_price)})`,
  `📦 Wants: ${esc(CONDITIONS[o.condition])}`,
  `⏰ Until the end of ${lastDay(o.deadline)}`,
  `👤 ${esc(o.name)}`,
];

const busy = new Set(); // offers being posted or removed right now
async function once(key, fn) {
  if (busy.has(key)) return;
  busy.add(key);
  try { await fn(); } finally { busy.delete(key); }
}

const postOffer = (id) => once(id, async () => {
  const o = await db.one(`SELECT * FROM offers WHERE id = $1 AND status = 'open' AND message_id IS NULL AND deadline > now()`, [id]);
  if (!o || !channel) return;
  const text = [`🛍 <b>New offer</b> · #${o.id}`, '', ...details(o)].join('\n');
  const buttons = [[{ text: '📞 Show phone', callback_data: `phone:${o.id}` }]];
  if (APP_LINK && o.product_id) buttons.push([{ text: '🔎 View item', url: `${APP_LINK}?startapp=p_${o.product_id}` }]);
  // protect_content: a post can't be forwarded out of the channel
  const common = { chat_id: channel.id, parse_mode: 'HTML', protect_content: true, reply_markup: { inline_keyboard: buttons } };
  const photo = PUBLIC_URL && /\.(jpg|png|webp)$/.test(o.image) ? `${PUBLIC_URL}${o.image}` : '';
  let r = photo ? await call('sendPhoto', { ...common, photo, caption: text }) : null;
  const hasPhoto = Boolean(r && r.ok);
  if (!r || (!r.ok && !r.later)) r = await call('sendMessage', { ...common, text });
  if (!r.ok) {
    console.warn(`Offer ${o.id} not posted: ${r.error}`);
    await db.run('UPDATE offers SET post_error = $1 WHERE id = $2', [r.error, o.id]);
    return; // tried again by sweep()
  }
  await db.run(`UPDATE offers SET chat_id = $1, message_id = $2, has_photo = $3, post_error = '' WHERE id = $4`,
    [channel.id, r.result.message_id, hasPhoto, o.id]);
});

// Takes a closed offer out of the channel, and the number out of the bot's messages to sellers
const removePost = (id) => once(id, async () => {
  const o = await db.one(`SELECT * FROM offers WHERE id = $1 AND status = 'closed'`, [id]);
  if (!o) return;
  if (o.message_id && !o.post_gone) {
    const post = { chat_id: o.chat_id, message_id: o.message_id };
    let r = await call('deleteMessage', post);
    if (!r.ok && !r.later) {
      // Telegram may refuse to delete posts older than 48 hours; they can still be emptied
      r = await call(o.has_photo ? 'editMessageCaption' : 'editMessageText', {
        ...post, parse_mode: 'HTML', reply_markup: { inline_keyboard: [] },
        [o.has_photo ? 'caption' : 'text']: `⛔️ <b>Closed</b>\n${esc(o.title)}`,
      });
    }
    if (!r.later) {
      if (!r.ok) console.warn(`Post of offer ${o.id} not removed: ${r.error}`);
      await db.run('UPDATE offers SET post_gone = true WHERE id = $1', [o.id]);
    }
  }
  for (const v of await db.all('SELECT user_id, dm_message_id FROM offer_views WHERE offer_id = $1 AND dm_message_id IS NOT NULL', [o.id])) {
    const r = await call('editMessageText', {
      chat_id: v.user_id, message_id: v.dm_message_id, parse_mode: 'HTML', reply_markup: { inline_keyboard: [] },
      text: `⛔️ <b>This offer has ended</b>\n${esc(o.title)} · ${esc(o.name)}\n\nPlease don't call this shopper about it any more.`,
    });
    if (!r.later) await db.run('UPDATE offer_views SET dm_message_id = NULL WHERE offer_id = $1 AND user_id = $2', [o.id, v.user_id]);
  }
});

// reason: shopper | admin. Returns false if it was closed already.
async function closeOffer(id, reason) {
  const n = await db.run(`UPDATE offers SET status = 'closed', closed_reason = $2, closed_at = now() WHERE id = $1 AND status = 'open'`, [id, reason]);
  if (n) removePost(id).catch((err) => console.warn(`Offer ${id} not removed yet:`, err.message));
  return Boolean(n);
}

// Every half minute: end offers whose deadline passed, and finish what Telegram didn't take earlier
let sweeping = false;
async function sweep() {
  if (sweeping) return;
  sweeping = true;
  try {
    await db.run(`UPDATE offers SET status = 'closed', closed_reason = 'deadline', closed_at = now() WHERE status = 'open' AND deadline <= now()`);
    const ended = await db.all(`
      SELECT id FROM offers o WHERE status = 'closed' AND ((message_id IS NOT NULL AND NOT post_gone)
        OR EXISTS (SELECT 1 FROM offer_views v WHERE v.offer_id = o.id AND v.dm_message_id IS NOT NULL))
      ORDER BY id LIMIT 20`);
    for (const o of ended) await removePost(o.id);
    const waiting = channel ? await db.all(`SELECT id FROM offers WHERE status = 'open' AND message_id IS NULL ORDER BY id LIMIT 10`) : [];
    for (const o of waiting) await postOffer(o.id);
  } catch (err) {
    console.warn('Offers check failed:', err.message);
  } finally {
    sweeping = false;
  }
}

// ── "Show phone" ─────────────────────────────────────────────
// Sends the seller a private message with the number and a Copy button. Returns:
//   { number: text for a pop-up }  the seller has the number
//   { no: text }                   they can't have it
//   { start: true }                the bot can't write to them until they press Start
async function showPhone(from, offerId) {
  const { shop, no } = await sellerShop(from);
  if (!shop) return { no };
  const o = await db.one(`SELECT * FROM offers WHERE id = $1 AND status = 'open' AND deadline > now()`, [offerId]);
  if (!o) return { no: 'This offer has ended.' };
  if (o.user_id === from.id) return { no: 'This is your own offer.' };

  // Written down before the number is given out; taken back below if it could not be delivered
  const view = await db.one(`
    INSERT INTO offer_views (offer_id, user_id, shop_id, shop_name) VALUES ($1, $2, $3, $4)
    ON CONFLICT (offer_id, user_id) DO UPDATE SET times = offer_views.times + 1, last_at = now(),
      shop_id = EXCLUDED.shop_id, shop_name = EXCLUDED.shop_name
    RETURNING dm_message_id
  `, [o.id, from.id, shop.id, shop.name]);
  const r = await call('sendMessage', {
    chat_id: from.id,
    parse_mode: 'HTML',
    text: [`📞 ${esc(o.phone)}`, '', ...details(o)].join('\n'), // Telegram makes the number tappable: tap to call
    reply_markup: { inline_keyboard: [[{ text: '📋 Copy number', copy_text: { text: o.phone } }]] },
  });
  if (!r.ok) {
    await db.run('UPDATE offer_views SET times = times - 1 WHERE offer_id = $1 AND user_id = $2', [o.id, from.id]);
    await db.run('DELETE FROM offer_views WHERE offer_id = $1 AND user_id = $2 AND times < 1', [o.id, from.id]);
    return r.later ? { no: 'Telegram is busy. Please try again in a moment.' } : { start: true };
  }
  await db.run('UPDATE offer_views SET dm_message_id = $3 WHERE offer_id = $1 AND user_id = $2', [o.id, from.id, r.result.message_id]);
  if (view.dm_message_id) await call('deleteMessage', { chat_id: from.id, message_id: view.dm_message_id }); // the one from an earlier tap
  return { number: `📞 ${o.phone}\n${o.name.slice(0, 60)}\n\nTo copy it or call, open your chat with the Waga bot.` };
}

async function buttonTap(q) {
  const m = /^phone:(\d+)$/.exec(q.data || '');
  const answer = { callback_query_id: q.id };
  if (m) {
    const r = await showPhone(q.from, Number(m[1]));
    if (r.start) answer.url = `https://t.me/${telegram.botInfo().username}?start=phone_${m[1]}`;
    else Object.assign(answer, { text: r.number || r.no, show_alert: true });
  }
  await call('answerCallbackQuery', answer);
}

// The seller pressed Start after tapping "Show phone". Returns true if the message was for us.
async function startMessage(msg) {
  const m = /^\/start phone_(\d+)$/.exec(msg.text || '');
  if (!m || msg.chat.type !== 'private') return false;
  const r = await showPhone(msg.from, Number(m[1]));
  if (r.no) await call('sendMessage', { chat_id: msg.chat.id, text: r.no });
  return true;
}

// ── Start ────────────────────────────────────────────────────
async function start() {
  await loadChannel();
  setInterval(sweep, 30 * 1000).unref();
  sweep();
}

module.exports = {
  start, sweep, getChannel, channelStatus, connectChannel, disconnectChannel,
  postOffer, closeOffer, lastDay,
  botHandlers: { buttonTap, joinRequest, botChannel, startMessage },
};
