// Links from ads: t.me/<bot>?start=p_120_ad103 opens the bot, and Start answers with item 120
// (photo, price, phone, buttons) instead of the general welcome. "ad103" says which ad the person
// came from and can be left out. Every Start is counted, for "People from ads" in Waga Admin.
const db = require('./db');
const config = require('./config');
const { sendInquiry } = require('./telegram');

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CONDITION = { new: 'አዲስ', used: 'ያገለገለ' };
const appButton = (text, path = '/') => [{ text, web_app: { url: `${config.PUBLIC_URL}${path}` } }];

// 0911234567 → +251911234567, which Telegram turns into a tap-to-call link
function callNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (/^0\d{9}$/.test(digits)) return `+251${digits.slice(1)}`;
  if (/^251\d{9}$/.test(digits)) return `+${digits}`;
  return digits.length >= 9 ? String(phone).trim() : '';
}

const countStart = (userId, source, productId) => db.run(`
  INSERT INTO bot_starts (day, source, product_id, user_id) VALUES (${db.today}, $1, $2, $3)
  ON CONFLICT (day, source, product_id, user_id) DO UPDATE SET starts = bot_starts.starts + 1
`, [source, productId, userId]).catch((err) => console.warn('Start not counted:', err.message));

function itemCard(p) {
  const price = Number(p.price).toLocaleString('en-US');
  const phone = callNumber(p.shop_phone);
  const desc = (p.description || '').trim();
  const text = [
    `📱 <b>${esc(p.title)}</b>`,
    `💰 <b>${price} ብር</b>`,
    `📦 ${esc(CONDITION[p.condition] || p.condition)}`,
    desc ? `📝 ${esc(desc.length > 300 ? `${desc.slice(0, 300)}…` : desc)}` : '',
    `🏪 ${esc(p.shop_name)} · ${esc(p.city)}`,
    phone ? `\n📞 ለመደወል ቁጥሩን ይጫኑ፦ ${esc(phone)}` : '',
  ].filter(Boolean).join('\n');
  const buttons = [appButton('🔎 ፎቶና ዝርዝር ይመልከቱ', `/?p=${p.id}`)];
  const username = String(p.shop_telegram || '').replace(/^@/, '');
  if (/^\w{4,32}$/.test(username)) {
    const hello = `ሰላም! ${p.title} (${price} ብር) አሁንም አለ? #${p.id}`;
    buttons.push([{ text: '💬 ለሻጩ ይጻፉ', url: `https://t.me/${username}?text=${encodeURIComponent(hello)}` }]);
  }
  buttons.push(appButton('🛍 ሌሎች ዕቃዎች'));
  const img = (p.images || [])[0];
  const photoUrl = img && /\.(jpg|png|webp)$/.test(img) ? `${config.PUBLIC_URL}${img}` : null;
  return { text, caption: text, photoUrl, buttons };
}

// Returns true if the message was a Start and has been answered
async function startMessage(msg) {
  if (!msg.from || msg.chat.type !== 'private' || !/^\/start(\s|$)/.test(msg.text || '')) return false;
  const m = /^\/start p_(\d{1,9})(?:_(ad\d{1,6}))?$/i.exec(msg.text.trim());
  const p = m && await db.one(`
    SELECT p.*, s.name AS shop_name, s.city, s.phone AS shop_phone, s.telegram AS shop_telegram
    FROM products p JOIN shops s ON s.id = p.shop_id
    WHERE p.id = $1 AND p.status = 'active' AND s.status = 'active'`, [Number(m[1])]);
  await countStart(msg.from.id, m && m[2] ? m[2].toLowerCase() : '', m ? Number(m[1]) : 0);

  let card;
  if (p) card = itemCard(p);
  else {
    card = {
      text: m
        ? 'ይቅርታ፣ ይህ ዕቃ አሁን የለም።\n\nሌሎች ስልኮችንና ዕቃዎችን ይመልከቱ 👇'
        : '👋 <b>ወደ Waga እንኳን ደህና መጡ!</b>\n\nስልኮችንና ዕቃዎችን ይመልከቱ፣ ዋጋ ያቅርቡ፣ ወይም የራስዎን ሱቅ በነፃ ይክፈቱ።\n\n<i>Buy and sell across Ethiopia.</i>',
      buttons: [appButton('🛍 Waga ይክፈቱ')],
    };
  }
  // The line to Telegram sometimes drops for a moment, so try again before giving up
  for (let i = 0; i < 3; i++) {
    const r = await sendInquiry(msg.chat.id, card);
    if (r.ok) break;
    console.warn('Start not answered:', r.error);
    if (/blocked|not found|deactivated/i.test(r.error || '')) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return true;
}

// Last 30 days: who pressed Start from each ad, and how many of them then opened Waga
const adStarts = () => db.all(`
  SELECT b.source, b.product_id, p.title, COUNT(DISTINCT b.user_id) AS people,
    COUNT(DISTINCT b.user_id) FILTER (WHERE EXISTS (
      SELECT 1 FROM app_opens o WHERE o.user_id = b.user_id AND o.day >= b.day)) AS opened
  FROM bot_starts b LEFT JOIN products p ON p.id = b.product_id
  WHERE b.day > ${db.today} - 30
  GROUP BY b.source, b.product_id, p.title
  ORDER BY (b.source = ''), MAX(b.day) DESC, people DESC LIMIT 8`);

module.exports = { startMessage, adStarts };
