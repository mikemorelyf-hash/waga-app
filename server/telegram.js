// Telegram bot:
//  • answers /start (the item an ad was for, or a welcome; see itemlinks.js)
//  • notifies shop owners when the admin activates or deactivates their shop
//  • delivers "new inquiry" cards to sellers (item details + customer contact)
//  • saves a customer's phone number when they choose to share it
//  • passes everything about offers and the sellers channel to offers.js
const { BOT_TOKEN, PUBLIC_URL, TELEGRAM_API } = require('./config');
const { cleanPhone, saveVerifiedPhone } = require('./auth');

const api = (method, body) =>
  fetch(`${TELEGRAM_API}/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(method === 'getUpdates' ? 45000 : 15000),
  }).then((r) => r.json());

let me = null; // the bot's own account: { id, username }
const botInfo = () => me;

function openButton(text) {
  return { inline_keyboard: [[{ text, web_app: { url: `${PUBLIC_URL}/` } }]] };
}

// Sends someone a message from the bot. Returns true if Telegram delivered it.
async function notify(chatId, text, shopButton = true) {
  if (!BOT_TOKEN) return false;
  try {
    const r = await api('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      ...(shopButton && PUBLIC_URL ? { reply_markup: openButton('Open my shop') } : {}),
    });
    if (!r.ok) console.warn('Telegram notify failed:', r.description);
    return Boolean(r.ok);
  } catch (err) {
    console.warn('Telegram notify failed:', err.message);
    return false;
  }
}

/**
 * Sends a seller the inquiry card. Uses the item photo when Telegram can show it
 * (JPG/PNG/WEBP), otherwise a text message. Returns { ok, error }.
 */
async function sendInquiry(chatId, { text, caption, photoUrl, buttons }) {
  if (!BOT_TOKEN) return { ok: false, error: 'BOT_TOKEN is not set' };
  const reply_markup = { inline_keyboard: buttons };
  try {
    if (photoUrl) {
      const r = await api('sendPhoto', { chat_id: chatId, photo: photoUrl, caption, parse_mode: 'HTML', reply_markup });
      if (r.ok) return { ok: true };
    }
    const r = await api('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true } });
    return r.ok ? { ok: true } : { ok: false, error: r.description };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// handlers: what to do with offers (see botHandlers in offers.js)
async function startBot(handlers) {
  if (!BOT_TOKEN || !PUBLIC_URL) {
    console.log('Bot not started (set BOT_TOKEN and PUBLIC_URL to enable it).');
    return;
  }
  // Menu button next to the chat input opens the Mini App
  await api('setChatMenuButton', {
    menu_button: { type: 'web_app', text: 'Open Waga', web_app: { url: `${PUBLIC_URL}/` } },
  }).catch(() => {});
  await api('deleteWebhook').catch(() => {});
  console.log('Telegram bot is running.');

  // One message from Telegram
  async function handle(update) {
    if (update.callback_query) return handlers.buttonTap(update.callback_query);
    if (update.chat_join_request) return handlers.joinRequest(update.chat_join_request);
    if (update.my_chat_member) {
      const m = update.my_chat_member;
      return handlers.botChannel(m.chat, m.new_chat_member.status === 'administrator', m.from);
    }
    if (update.channel_post) return handlers.botChannel(update.channel_post.chat, true);

    const msg = update.message;
    if (!msg) return;
    // A customer shared their own phone number (from the app's "Share phone" prompt)
    if (msg.contact && msg.from && msg.contact.user_id === msg.from.id) {
      const phone = cleanPhone(msg.contact.phone_number);
      if (phone) await saveVerifiedPhone(msg.from.id, phone);
      return;
    }
    if (await handlers.startMessage(msg)) return;
    await handlers.itemStart(msg);
  }

  let offset = 0;
  for (;;) {
    try {
      if (!me) me = (await api('getMe')).result || null;
      const res = await api('getUpdates', {
        offset, timeout: 30,
        allowed_updates: ['message', 'callback_query', 'chat_join_request', 'my_chat_member', 'channel_post'],
      });
      if (!res.ok) throw new Error(res.description || 'Telegram gave no answer');
      for (const update of res.result) {
        offset = update.update_id + 1;
        await handle(update).catch((err) => console.warn('Bot message failed:', err.message));
      }
    } catch (err) {
      console.warn('Bot polling error:', err.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

module.exports = { api, botInfo, notify, sendInquiry, startBot };
