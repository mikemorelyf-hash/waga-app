/* Waga — Telegram Mini App (buyers + sellers). Plain JS, no build step. */
(() => {
  'use strict';

  // ── Telegram setup ─────────────────────────────────────────
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = Boolean(tg && tg.initData);
  const tgCall = (fn) => { try { fn(); } catch { /* older Telegram clients */ } };
  if (tg) {
    tgCall(() => tg.ready());
    tgCall(() => tg.expand());
    tgCall(() => tg.setHeaderColor('#d4d4d4'));
    tgCall(() => tg.setBackgroundColor('#d4d4d4'));
    tgCall(() => tg.setBottomBarColor('#f5f6f3')); // same as the page, so the bottom has no edge
    tgCall(() => tg.disableVerticalSwipes());
  }
  // Loading screen (drawn by index.html): the bar moves at real steps and the screen fades
  // out once the first page is ready to use (never later than 15 s).
  const progress = (v, next) => { try { window.waga.progress(v, next); } catch { /* no loading screen */ } };
  progress(0.4, 0.68); // app scripts loaded
  function hideSplash() {
    const splash = document.getElementById('splash');
    if (!splash || splash.dataset.leaving) return;
    splash.dataset.leaving = '1';
    try { performance.mark('waga:ready'); } catch { /* old browsers */ }
    progress(1);
    setTimeout(() => splash.classList.add('out'), 220);
    setTimeout(() => splash.remove(), 650);
  }
  setTimeout(hideSplash, 15000);
  const haptic = (kind = 'light') => tgCall(() => tg.HapticFeedback.impactOccurred(kind));
  const hapticOk = () => tgCall(() => tg.HapticFeedback.notificationOccurred('success'));

  // In a normal browser (DEV_MODE), add ?as=1002 to the URL to act as another test user.
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  // Last data the app saw, kept on the phone so the next open shows it at once
  // (then quietly refreshed). Kept per Telegram account.
  const who = (() => {
    try { return String(tg.initDataUnsafe.user.id); } catch { /* browser test */ }
    return `web${new URLSearchParams(location.search).get('as') || store.get('waga_dev_user') || ''}`;
  })();
  const saved = {
    get(k) { try { return JSON.parse(store.get(`waga_c_${who}_${k}`)); } catch { return null; } },
    set(k, v) { store.set(`waga_c_${who}_${k}`, JSON.stringify(v)); },
  };
  // Requests started early (while the app is still starting), picked up by the page that needs them
  const early = new Map();
  const asUser = new URLSearchParams(location.search).get('as');
  if (asUser) store.set('waga_dev_user', asUser);

  // ── Small helpers ──────────────────────────────────────────
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const view = $('#view');
  const nav = $('#nav');

  const ICONS = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.2-4.2"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    store: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    arrow: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
    filter: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    verified: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    shirt: '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
    smartphone: '<rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M12 18h.01"/>',
    tablet: '<rect x="4" y="2" width="16" height="20" rx="2.5"/><path d="M12 18h.01"/>',
    headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1"/>',
    bag: '<path d="M16 10a4 4 0 0 1-8 0"/><path d="M3.103 6.034h17.794"/><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"/>',
    sparkle: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    footprints: '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/>',
    baby: '<path d="M9 12h.01"/><path d="M15 12h.01"/><path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5"/><path d="M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  };
  // Pictures for the category cards on the home page
  // Each picture gets a box that suits its shape (w × h px) so all icons look the same size,
  // and a soft tint for its tile.
  const SUB_PICS = {
    Smartphones: { src: '/assets/categories/smartphones.webp', w: 44, h: 44, tint: 'linear-gradient(150deg, #eef4ff, #d7e4fb)' },
    Accessories: { src: '/assets/categories/accessories.webp', w: 46, h: 46, tint: 'linear-gradient(150deg, #f3f4f7, #dde1e8)' },
    Men: { src: '/assets/categories/men.webp', w: 39, h: 57, tint: 'linear-gradient(150deg, #f1f3ef, #dfe4dc)' },
    Women: { src: '/assets/categories/women.webp', w: 48, h: 43, tint: 'linear-gradient(150deg, #fdf0f3, #f6d9e1)' },
    Kids: { src: '/assets/categories/kids.webp', w: 48, h: 36, tint: 'linear-gradient(150deg, #fff1f6, #fbdbe8)' },
  };
  // Types that are not open yet (set in server/config.js → COMING_SOON). They show blurred with a
  // "Coming soon" tag; tapping one only shows a note. A category is coming soon when all its types are.
  const isSoon = (sub) => (state.meta.comingSoon || []).includes(sub);
  const isSoonCat = (cat) => {
    const c = state.meta.catalog[cat];
    return Boolean(c && c.subcategories.length && c.subcategories.every(isSoon));
  };
  const soonNote = (name) => { haptic(); toast(`${name} is coming soon`, false, 'clock'); };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-soon]');
    if (b) { e.preventDefault(); soonNote(b.dataset.soon); }
  });
  // Brand logos for the brand buttons (Apple glyph; Samsung is its wordmark)
  const BRAND_LOGOS = {
    apple: '<svg class="apple-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg><span>Apple</span>',
    samsung: '<span class="samsung-word">SAMSUNG</span>',
  };
  // Telegram paper-plane logo (white, on the blue button)
  const TG_LOGO = '<svg class="tg-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/></svg>';
  // Round Telegram + Call buttons (used on sample items, which have no seller of their own)
  const contactDots = (shop, item) => {
    const phone = (shop.phone || '').replace(/\s/g, '');
    if (!shop.telegram && !phone) return '';
    return `<div class="contact-dots">
      ${shop.telegram ? `<button class="dot-btn tg" data-tg="${esc(shop.telegram)}"${item ? ` data-pid="${item.id}"` : ''} aria-label="Message on Telegram">${TG_LOGO}</button>` : ''}
      ${phone ? `<a class="dot-btn call" href="tel:${esc(phone)}" aria-label="Call">${icon('phone')}</a>` : ''}
    </div>`;
  };
  document.addEventListener('click', (e) => {
    const tgBtn = e.target.closest('[data-tg]');
    if (!tgBtn) return;
    const item = tgBtn.dataset.pid && state.items[tgBtn.dataset.pid];
    if (item) contactSeller(item, tgBtn.dataset.tg);
    else { haptic('medium'); openLink(`https://t.me/${tgBtn.dataset.tg}`); }
  });

  // Customer taps "Message" on an item:
  //  1. once, Telegram asks if they want to share their phone number with sellers
  //  2. the Waga bot sends the seller a card with the item details and the customer's contact
  //  3. the chat with the seller opens with a message about the item already typed in
  let askedForPhone = false;
  async function contactSeller(item, sellerUsername) {
    haptic('medium');
    let phone = '';
    const me = state.meta.user || {};
    if (inTelegram && !me.hasPhone && !askedForPhone && tg.requestContact && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9')) {
      askedForPhone = true;
      const shared = await new Promise((resolve) => {
        try { tg.requestContact((ok, res) => resolve(ok ? (res || {}) : null)); } catch { resolve(null); }
      });
      if (shared) {
        me.hasPhone = true;
        phone = shared.responseUnsafe?.contact?.phone_number || '';
      }
    }
    try {
      await Promise.race([
        api('/inquiry', { method: 'POST', body: { productId: item.id, phone } }),
        new Promise((r) => setTimeout(r, 4000)),
      ]);
    } catch { /* the chat still opens */ }
    const draft = `Hi! I'm interested in "${item.title}" – ${money(item.price)} on Waga.`;
    openLink(`https://t.me/${sellerUsername}?text=${encodeURIComponent(draft)}`);
  }
  const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = (n) => `ETB ${Number(n).toLocaleString('en-US')}`;
  const price = (n, cls = '') => `<div class="money ${cls}"><small>ETB</small> ${Number(n).toLocaleString('en-US')}</div>`;
  // Shows 68000 as 68,000 while typing; returns a function that gives the plain number
  function amountInput(input) {
    const read = () => Number(input.value.replace(/\D/g, '').slice(0, 9));
    const write = () => { input.value = read() ? read().toLocaleString('en-US') : ''; };
    input.addEventListener('input', write);
    write();
    return read;
  }
  const initial = (name) => esc((name || '?').trim().charAt(0).toUpperCase());
  // Small copy of an uploaded photo (/uploads/abc.jpg -> /uploads/abc-t.jpg) for lists
  const thumbUrl = (u) => (/^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(u) ? u.replace(/\.(\w+)$/, '-t.$1') : u);
  const thumbImg = (u, extra = '') => `<img src="${esc(thumbUrl(u))}" data-full="${esc(u)}" loading="lazy" decoding="async" alt=""${extra}>`;
  // Older photos have no small copy: fall back to the full photo
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.dataset.full && !img.dataset.fellBack) {
      img.dataset.fellBack = '1';
      img.src = img.dataset.full;
    }
  }, true);
  const noimg = () => `<div class="noimg">${icon('image')}</div>`;

  function ago(iso) {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  async function api(path, { method = 'GET', body } = {}) {
    const headers = {};
    if (tg && tg.initData) headers['X-Telegram-Init-Data'] = tg.initData;
    const dev = store.get('waga_dev_user');
    if (dev) headers['X-Dev-User'] = dev;
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(`/api${path}`, { method, headers, body });
    } catch {
      throw new Error('No connection. Check your internet and try again.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    return data;
  }

  let toastTimer;
  function toast(msg, isError = false, ic = isError ? 'info' : 'check') {
    $('.toast')?.remove();
    const el = document.createElement('div');
    el.className = `toast${isError ? ' err' : ''}`;
    el.setAttribute('role', isError ? 'alert' : 'status');
    el.innerHTML = `${icon(ic)}<span>${esc(msg)}</span>`;
    document.body.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 2800);
    if (isError) tgCall(() => tg.HapticFeedback.notificationOccurred('error'));
  }

  // A button that is working: shows a spinner and can't be pressed twice
  const busy = (btn, on = true) => { btn.disabled = on; btn.classList.toggle('busy', on); };

  // Shows what is missing right under the field (and brings it into view) until it is filled in
  function flagField(field, msg) {
    $('.err-note', field)?.remove();
    field.classList.add('bad');
    field.insertAdjacentHTML('beforeend', `<div class="err-note" role="alert">${icon('info')}${esc(msg)}</div>`);
    field.scrollIntoView({ block: 'center', behavior: 'smooth' });
    tgCall(() => tg.HapticFeedback.notificationOccurred('error'));
    const clear = () => {
      field.classList.remove('bad');
      $('.err-note', field)?.remove();
      ['input', 'change', 'click'].forEach((ev) => field.removeEventListener(ev, clear));
    };
    ['input', 'change', 'click'].forEach((ev) => field.addEventListener(ev, clear));
  }

  function confirmBox(message) {
    return new Promise((resolve) => {
      if (inTelegram && tg.isVersionAtLeast && tg.isVersionAtLeast('6.2')) tg.showConfirm(message, (ok) => resolve(ok));
      else resolve(window.confirm(message));
    });
  }

  // A sheet that slides up from the bottom. The back button closes it first; opening another page closes it too.
  let closeSheet = null;
  function showBack() {
    if (tg) tgCall(() => (closeSheet || (stack.length > 1 && !current?.opts.tab) ? tg.BackButton.show() : tg.BackButton.hide()));
  }
  function openSheet(title, html, onMount) {
    closeSheet?.();
    const from = document.activeElement;
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    const sheet = document.createElement('div');
    sheet.className = 'sheet';
    sheet.tabIndex = -1;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    if (title) sheet.setAttribute('aria-label', title);
    sheet.innerHTML = `<div class="grab"></div>${title
      ? `<div class="sheet-head"><h3>${esc(title)}</h3><button class="shut" aria-label="Close">${icon('x')}</button></div>` : ''}${html}`;
    const close = () => {
      if (closeSheet !== close) return;
      closeSheet = null;
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('locked');
      scrim.classList.add('out');
      sheet.classList.add('out');
      setTimeout(() => { scrim.remove(); sheet.remove(); }, 230);
      showBack();
      if (from && from.isConnected) from.focus({ preventScroll: true });
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    closeSheet = close;
    scrim.addEventListener('click', close);
    $('.shut', sheet)?.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.classList.add('locked');
    document.body.append(scrim, sheet);
    sheet.focus({ preventScroll: true });
    showBack();
    onMount?.(sheet, close);
    return close;
  }

  // "Done!" moment after something that matters (offer sent, item published).
  // main / other: { label, href } or { label } (just closes)
  function doneSheet({ title, text, main, other }) {
    hapticOk();
    const btn = (b, cls) => (b.href ? `<a class="btn ${cls}" href="${b.href}">${b.label}</a>` : `<button class="btn ${cls}" data-close>${b.label}</button>`);
    openSheet('', `
      <div class="done" role="status">
        <svg class="tick" viewBox="0 0 52 52" aria-hidden="true"><circle class="ring" cx="26" cy="26" r="26"/><circle cx="26" cy="26" r="26"/><path d="m15.5 27 7.2 7L37 19.5"/></svg>
        <h3>${title}</h3><p>${text}</p>
      </div>
      <div class="foot tall">${btn(main, '')}${btn(other, 'light')}</div>`,
    (sheet, close) => $('[data-close]', sheet)?.addEventListener('click', close));
  }

  function openLink(url) {
    if (inTelegram && url.startsWith('https://t.me/')) tg.openTelegramLink(url);
    else if (inTelegram) tg.openLink(url);
    else window.open(url, '_blank', 'noopener');
  }

  // ── State ──────────────────────────────────────────────────
  const state = { meta: null, favs: new Set(), items: {} };

  function syncFavs(root = document) {
    $$('[data-fav]', root).forEach((b) => b.classList.toggle('on', state.favs.has(Number(b.dataset.fav))));
  }

  async function toggleFav(id) {
    haptic();
    const had = state.favs.has(id);
    had ? state.favs.delete(id) : state.favs.add(id);
    syncFavs();
    $$(`[data-fav="${id}"]`).forEach((b) => b.classList.toggle('pop', !had));
    try {
      const r = await api(`/favorites/${id}`, { method: 'POST' });
      r.saved ? state.favs.add(id) : state.favs.delete(id);
      syncFavs();
      if (r.saved) toast('Saved to your list', false, 'heart');
    } catch (err) {
      had ? state.favs.add(id) : state.favs.delete(id);
      syncFavs();
      toast(err.message, true);
    }
  }

  document.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.preventDefault();
      e.stopPropagation();
      toggleFav(Number(fav.dataset.fav));
    }
  });

  // ── Shared UI pieces ───────────────────────────────────────
  function card(p) {
    if (p.is_fav) state.favs.add(p.id);
    if (!state.items[p.id] || !state.items[p.id].full) state.items[p.id] = p; // for instant item pages
    const img = p.images[0];
    return `<a class="card" href="#/p/${p.id}">
      <div class="ph">${img ? thumbImg(img) : noimg()}
        ${p.condition === 'used' ? '<span class="badge">Used</span>' : ''}</div>
      <button class="fav-btn fav${state.favs.has(p.id) ? ' on' : ''}" data-fav="${p.id}" aria-label="Save item">${icon('heart')}</button>
      <div class="meta">${price(p.price, 'p')}<div class="t">${esc(p.title)}</div>
      <div class="loc">${[p.condition === 'used' ? 'Used' : 'New', esc(p.city || '')].filter(Boolean).join(' · ')}</div></div></a>`;
  }
  const skeletons = (n) => Array.from({ length: n }, () => '<div class="card-skel"><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>').join('');

  function emptyState(ic, title, text, action = '') {
    const pic = ic === 'logo' ? '<img class="ic" src="/assets/logo-192.webp" alt="">' : `<div class="ic">${icon(ic)}</div>`;
    return `<div class="empty">${pic}<h3>${title}</h3><p>${text}</p>${action}</div>`;
  }

  function avatar(shop, cls = '') {
    return `<div class="avatar ${cls}">${shop.logo ? `<img src="${esc(shop.logo)}" alt="">` : initial(shop.name)}</div>`;
  }

  // Inside Telegram we use Telegram's own back button; in a browser we draw one.
  const backBtn = () => (!inTelegram && current && !current.opts.tab
    ? `<button class="circle-btn" data-back aria-label="Back">${icon('back')}</button>` : '');
  function topbar(title, { right = '' } = {}) {
    return `<div class="topbar${current && !current.opts.tab ? ' inner' : ''}">${backBtn()}<h1>${esc(title)}</h1>${right}</div>`;
  }
  const rowGo = `<svg class="i row-go" viewBox="0 0 24 24" aria-hidden="true">${ICONS.chevron}</svg>`;
  // The light sheet every page sits on
  const page = (html, cls = '') => `<div class="page-sheet ${cls}">${html}</div>`;
  // Messages from the server are written for people; anything else is a fault in the app itself
  const errorPage = (err) => {
    const ours = err.constructor === Error;
    if (!ours) console.error(err);
    return topbar('Waga') + page(emptyState('info', 'Something went wrong', ours ? esc(err.message) : 'Please go back and try again.', '<a class="btn" href="#/">Go home</a>'));
  };
  // Under an empty page: something to look at (filled by popularRow)
  const popularBlock = `<section class="popular" hidden><div class="section-head"><h2>Most viewed</h2><a href="#/search?sort=popular">See all</a></div><div class="card-row"></div></section>`;

  // What a card shows (view counts etc. change all the time but are not on the card)
  const cardKey = (p) => [p.id, p.title, p.price, p.images[0] || '', p.condition, p.city, p.is_fav ? 1 : 0].join('|');
  function refreshCards(grid, items, oldKeys) {
    const keys = items.map(cardKey);
    const cards = [...grid.children];
    const sameIds = cards.length === items.length && items.every((p, i) => (oldKeys[i] || '').split('|')[0] === String(p.id));
    if (sameIds) {
      items.forEach((p, i) => {
        if (keys[i] === oldKeys[i]) { state.items[p.id] = state.items[p.id]?.full ? state.items[p.id] : p; return; }
        const t = document.createElement('template');
        t.innerHTML = card(p).trim();
        cards[i].replaceWith(t.content.firstChild);
      });
      return;
    }
    // Different items (new listings): swap the whole grid in one step, no empty frame
    const t = document.createElement('template');
    t.innerHTML = items.map(card).join('');
    grid.replaceChildren(t.content);
  }

  /** Paged product grid. Calling it again on the same element cancels the earlier load. */
  function feed(el, params, emptyHtml, onEmpty) {
    const token = {};
    el._feed = token;
    let offset = 0;
    el.innerHTML = `<div class="grid">${skeletons(4)}</div><div class="foot"></div>`;
    const grid = $('.grid', el);
    const foot = $('.foot', el);
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null));

    const firstPath = `/products?${new URLSearchParams({ ...clean, offset: 0, limit: 20 })}`;
    // Saved for instant opens: home, categories, brands and shops (not typed searches or prices)
    const savedKey = clean.q || clean.min || clean.max ? '' : `feed:${firstPath}`;
    const savedFirst = savedKey && saved.get(savedKey);
    let shown = ''; // what the grid shows from the saved copy
    if (savedFirst && savedFirst.items.length) {
      shown = savedFirst.items.map(cardKey).join('\n');
      grid.classList.add('instant');
      grid.innerHTML = savedFirst.items.map(card).join('');
      hideSplash();
    }

    async function load() {
      try {
        const path = `/products?${new URLSearchParams({ ...clean, offset, limit: 20 })}`;
        const pending = offset === 0 && early.get(path);
        if (pending) early.delete(path);
        const r = await (pending || api(path));
        if (el._feed !== token) return;
        if (offset === 0) {
          hideSplash();
          if (savedKey) saved.set(savedKey, { items: r.items, hasMore: r.hasMore });
          if (!r.items.length) { el.innerHTML = emptyHtml; onEmpty?.(el); return; }
          if (shown) {
            // Already showing the saved copy: change only the cards that look different
            refreshCards(grid, r.items, shown.split('\n'));
            shown = '';
            offset = r.items.length;
            foot.innerHTML = r.hasMore ? '<button class="more">Show more</button>' : '';
            $('.more', foot)?.addEventListener('click', (e) => { e.target.textContent = 'Loading…'; load(); });
            return;
          }
          grid.innerHTML = '';
        }
        grid.insertAdjacentHTML('beforeend', r.items.map(card).join(''));
        offset += r.items.length;
        foot.innerHTML = r.hasMore ? '<button class="more">Show more</button>' : '';
        $('.more', foot)?.addEventListener('click', (e) => { e.target.textContent = 'Loading…'; load(); });
      } catch (err) {
        if (el._feed !== token) return;
        hideSplash();
        if (offset === 0 && !shown) grid.innerHTML = '';
        foot.innerHTML = '<button class="more">Try again</button>';
        $('.more', foot).addEventListener('click', load);
        toast(err.message, true);
      }
    }
    load();
  }

  // Shrinks photos on the phone before upload (faster on mobile data).
  async function decode(file) {
    try {
      return await createImageBitmap(file);
    } catch {
      return new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = URL.createObjectURL(file);
      });
    }
  }
  function toJpeg(src, max, quality) {
    const scale = Math.min(1, max / Math.max(src.width, src.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(src.width * scale);
    canvas.height = Math.round(src.height * scale);
    canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
    return new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
  }

  // Product photos also get a small copy for lists; logos are just kept small.
  async function uploadImage(file, { max = 1400, thumb = true } = {}) {
    const src = await decode(file);
    const fd = new FormData();
    fd.append('image', await toJpeg(src, max, 0.82), 'photo.jpg');
    if (thumb) fd.append('thumb', await toJpeg(src, 560, 0.74), 'thumb.jpg');
    return (await api('/upload', { method: 'POST', body: fd })).url;
  }

  function pickFiles(multiple) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = multiple;
      input.onchange = () => resolve([...input.files]);
      input.click();
    });
  }

  // ── Router ─────────────────────────────────────────────────
  const routes = [
    [/^\/$/, homePage, { tab: 'home', cache: true }],
    [/^\/search$/, searchPage, { tab: 'search', cache: true }],
    [/^\/p\/(\d+)$/, productPage, { bar: true }],
    [/^\/shop\/(\d+)$/, shopPage, { cache: true }],
    [/^\/saved$/, savedPage, { tab: 'saved' }],
    [/^\/offers$/, offersPage, {}],
    [/^\/me$/, mePage, { tab: 'me' }],
    [/^\/me\/edit$/, shopEditPage, { bar: true }],
    [/^\/sell(?:\/(\d+))?$/, productFormPage, { bar: true }],
  ];
  const cache = new Map();
  const stack = [];
  let current = null; // { key, opts, el }

  const go = (hash) => { location.hash = hash; };
  function back() {
    haptic();
    if (closeSheet) { closeSheet(); return; }
    if (stack.length > 1) history.back();
    else go('#/');
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) back(); });
  if (tg) tgCall(() => tg.BackButton.onClick(back));

  // Updates the URL without re-rendering (used by search filters)
  function replaceQuery(path, query) {
    const qs = new URLSearchParams(Object.fromEntries(Object.entries(query).filter(([, v]) => v)));
    const hash = `#${path}${qs.toString() ? `?${qs}` : ''}`;
    history.replaceState(null, '', hash);
    if (current) current.key = hash;
    stack[stack.length - 1] = hash;
  }

  function renderNav(tab) {
    const items = [
      ['home', '#/', 'home', 'Home'],
      ['search', '#/search', 'search', 'Explore'],
      ['saved', '#/saved', 'heart', 'Saved'],
      ['me', '#/me', 'store', 'My shop'],
    ];
    nav.innerHTML = `<div class="dock-in">${items.map(([id, href, ic, label]) =>
      `<a href="${href}"${tab === id ? ' class="on" aria-current="page"' : ''}><span class="ico">${icon(ic)}</span>${label}</a>`).join('')}</div>`;
    nav.classList.toggle('hide', !tab);
  }

  let afterNav = null; // shown once the next page is open (e.g. "Your item is live")
  async function router() {
    closeSheet?.();
    const hash = location.hash || '#/';
    if (stack[stack.length - 2] === hash) stack.pop();
    else if (stack[stack.length - 1] !== hash) stack.push(hash);

    // Remember the page we are leaving (for instant "back")
    if (current && current.opts.cache) {
      cache.set(current.key, { el: current.el, scroll: window.scrollY });
      if (cache.size > 8) cache.delete(cache.keys().next().value);
    }

    const [path, qs] = hash.slice(1).split('?');
    const match = routes.map(([re, fn, opts]) => [path.match(re), fn, opts]).find(([m]) => m);
    const [m, fn, opts] = match || [[], homePage, { tab: 'home', cache: true }];

    renderNav(opts.tab);
    $('.actionbar')?.remove();
    $('.sticky-submit')?.remove();
    const cached = cache.get(hash);
    if (cached) {
      view.replaceChildren(cached.el);
      current = { key: hash, opts, el: cached.el };
      showBack();
      syncFavs(cached.el);
      cached.el._onShow?.();
      window.scrollTo(0, cached.scroll);
      return;
    }

    const el = document.createElement('div');
    view.replaceChildren(el);
    current = { key: hash, opts, el };
    showBack();
    window.scrollTo(0, 0);
    const then = afterNav;
    afterNav = null;
    if (then) setTimeout(then, 250);
    try {
      await fn(el, m.slice(1), new URLSearchParams(qs || ''));
      if (!$('.feed .skel', el)) hideSplash(); // pages with a list wait for its first items
    } catch (err) {
      el.innerHTML = errorPage(err);
      hideSplash();
    }
  }

  // Attach a fixed bar (action bar / submit button) that belongs to a page
  function attachBar(el, html, cls) {
    const bar = document.createElement('div');
    bar.className = `dock ${cls}`;
    bar.innerHTML = `<div class="dock-in">${html}</div>`;
    if (el.isConnected) document.body.appendChild(bar); // user may have left while loading
    return bar;
  }

  // ── Home banners ───────────────────────────────────────────
  // style: '' (green), 'dark' or 'yellow' — the colour the photo fades into behind the text.
  // pos: which part of the photo stays in view when the banner is cropped.
  // cut: the photo is a cut-out person on the right with an empty left side (gets a longer fade).
  const BANNERS = [
    { style: '', href: '#/me', tag: 'Free for sellers', title: 'Open your shop and sell to all of Ethiopia', cta: 'Start selling', img: 'banner-shop.webp', pos: '100% 0%', cut: true },
    { style: 'dark', href: '#/search?category=phones', tag: 'Phones', title: 'New & used phones from trusted shops', cta: 'Shop phones', img: 'banner-phones.webp', pos: '100% 0%', cut: true },
    { style: 'yellow', href: '#/search?category=clothing', tag: 'Clothing', title: 'Fresh fashion, shoes & Habesha kemis', cta: 'Shop clothing', art: 'shirt' },
    { style: 'yellow', href: '#/search?category=clothing', tag: 'Clothing', title: 'New looks for every road trip', cta: 'Shop clothing', img: 'road-1.webp', pos: '70% 40%' },
    { style: 'dark', href: '#/search?category=phones', tag: 'Phones', title: 'Find your next phone in minutes', cta: 'Shop phones', img: 'road-2.webp', pos: '60% 50%' },
    { style: '', href: '#/search?category=clothing', tag: 'Style', title: 'Style that turns heads', cta: 'Shop clothing', img: 'road-3.webp', pos: '65% 40%' },
    { style: 'dark', href: '#/search?category=phones', tag: 'Phones', title: 'Late-night deals on phones', cta: 'Shop phones', img: 'road-4.webp', pos: '75% 50%' },
    { style: '', href: '#/search', tag: 'Waga', title: 'Shop with friends across Ethiopia', cta: 'Explore', img: 'road-5.webp', pos: '65% 45%' },
    { style: 'dark', href: '#/search', tag: 'Anywhere', title: 'Shop anywhere, anytime', cta: 'Explore', img: 'road-6.webp', pos: '70% 40%' },
    { style: '', href: '#/me', tag: 'Free for sellers', title: "Turn what you don't use into cash", cta: 'Sell on Waga', img: 'road-7.webp', pos: '65% 40%' },
  ];
  // Carousel markup. lazyAll: also lazy-load the first photo (when the carousel is lower on the page)
  const bannersBlock = (lazyAll = false) => `
      <div class="banners">${bannerOrder().map((b, i) => bannerHtml(b, lazyAll ? i + 1 : i)).join('')}</div>
      <div class="dots" aria-hidden="true">${BANNERS.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>`;
  // Banners you can open come first, "coming soon" ones last
  const bannerSoonCat = (b) => {
    const cat = (/category=(\w+)/.exec(b.href) || [])[1];
    return cat && isSoonCat(cat) ? cat : '';
  };
  const bannerOrder = () => [...BANNERS.filter((b) => !bannerSoonCat(b)), ...BANNERS.filter(bannerSoonCat)];

  // Dots + auto-advance: each banner stays 15 seconds; the countdown restarts whenever the
  // banners move (auto or by a swipe), so every banner gets its full time.
  // Returns a function that restarts the countdown (used when a cached page is shown again).
  const BANNER_SECONDS = 15;
  function mountBanners(root) {
    const banners = $('.banners', root);
    const dots = $$('.dots i', root);
    if (!banners || !dots.length) return () => {};
    let timer;
    const active = () => Math.round(banners.scrollLeft / banners.clientWidth);
    const stayStill = window.matchMedia('(prefers-reduced-motion: reduce)'); // phone setting: no moving parts
    const scheduleNext = () => {
      clearTimeout(timer);
      if (stayStill.matches) return;
      timer = setTimeout(() => {
        if (!root.isConnected) return; // page not on screen; restarts when shown again
        const next = (active() + 1) % dots.length;
        banners.scrollTo({ left: next * banners.clientWidth, behavior: 'smooth' });
      }, BANNER_SECONDS * 1000);
    };
    banners.addEventListener('scroll', () => {
      dots.forEach((d, i) => d.classList.toggle('on', i === active()));
      scheduleNext();
    }, { passive: true });
    scheduleNext();
    return scheduleNext;
  }

  function bannerHtml(b, i) {
    // A banner for a category that is coming soon says so and doesn't open anything
    const soonCat = bannerSoonCat(b);
    const soon = soonCat ? state.meta.catalog[soonCat].label : '';
    const cta = soon ? '<span class="cta soon">Coming soon</span>' : `<span class="cta">${esc(b.cta)}<span>${icon('arrow')}</span></span>`;
    const text = `<span class="tag">${esc(b.tag)}</span><h3>${esc(b.title)}</h3>${cta}`;
    const open = (cls) => (soon
      ? `<div class="${cls}" role="button" aria-disabled="true" data-soon="${esc(soon)}">`
      : `<a class="${cls}" href="${b.href}">`);
    const close = soon ? '</div>' : '</a>';
    if (b.art) {
      return `${open(`banner ${b.style}`)}<span class="ring"></span>${text}
        <svg class="art" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.1" stroke-linejoin="round">${ICONS[b.art]}</svg>${close}`;
    }
    // Only the first photo loads straight away; the rest load as they come into view
    return `${open(`banner ${b.style} has-photo${b.cut ? ' cut' : ''}`)}
      <img class="bg" src="/assets/banners/${b.img}" alt="" style="--pos:${b.pos}" decoding="async"${i ? ' loading="lazy"' : ''}>
      <span class="shade"></span>${text}${close}`;
  }

  // ── Pages ──────────────────────────────────────────────────
  // "Most viewed" on the home page: a row of cards that slides sideways. Like the main list, it shows
  // the copy saved on the phone first, then refreshes. Hidden while there are too few items for a row.
  const POPULAR_PATH = `/products?${new URLSearchParams({ sort: 'popular', offset: 0, limit: 8 })}`;
  async function popularRow(box) {
    const row = $('.card-row', box);
    const old = saved.get(`feed:${POPULAR_PATH}`)?.items || [];
    const enough = (items) => items.length > 3;
    row.innerHTML = enough(old) ? old.map(card).join('') : skeletons(3);
    if (enough(old)) { row.classList.add('instant'); box.hidden = false; }
    try {
      const pending = early.get(POPULAR_PATH);
      early.delete(POPULAR_PATH);
      const { items } = await (pending || api(POPULAR_PATH));
      saved.set(`feed:${POPULAR_PATH}`, { items });
      box.hidden = !enough(items);
      refreshCards(row, items, enough(old) ? old.map(cardKey) : []);
    } catch {
      box.hidden = !enough(old); // the main list below says what went wrong
    }
  }

  function homePage(el) {
    const { catalog, shop } = state.meta;
    const subs = Object.entries(catalog).flatMap(([cat, c]) => c.subcategories.map((s) => [cat, s]));
    // Apple / Samsung shortcuts: every open type that has brands
    const brands = subs.filter(([, s]) => !isSoon(s)).flatMap(([cat, s]) => ((state.meta.brands || {})[s] || [])
      .map((b) => ({ ...b, href: `#/search?${new URLSearchParams({ category: cat, sub: s, brand: b.id })}` })));
    el.innerHTML = `
      <div class="topbar home-top">
        <div class="brand"><img src="/assets/logo-192.webp" alt=""><div><b>WAGA</b><small>GEBEYA</small></div></div>
        <a class="circle-btn" href="#/me" aria-label="My shop">${icon('store')}${shop && shop.status === 'pending' ? '<span class="dot"></span>' : ''}</a>
      </div>
      <a class="search" href="#/search?focus=1"><svg class="i" viewBox="0 0 24 24">${ICONS.search}</svg>
        <input placeholder="What are you looking for?" readonly tabindex="-1"><span class="filter-btn">${icon('filter')}</span></a>

${bannersBlock()}

      <div class="page-sheet home-sheet">
        <div class="section-head"><h2>Categories</h2></div>
        <div class="cat-row">${subs.map(([cat, s]) => {
          const pic = SUB_PICS[s];
          const plate = (soon) => `<span class="plate"${pic ? ` style="background:${pic.tint}"` : ''}>${pic
            ? `<img src="${pic.src}" alt="" style="width:${pic.w}px;height:${pic.h}px">`
            : icon('tag')}${soon ? '<span class="soon-tag">Coming soon</span>' : ''}</span>`;
          return isSoon(s)
            ? `<div class="cat-card soon" role="button" aria-disabled="true" data-soon="${esc(s)}">${plate(true)}<b>${esc(s)}</b></div>`
            : `<a class="cat-card" href="#/search?category=${cat}&sub=${encodeURIComponent(s)}">${plate()}<b>${esc(s)}</b></a>`;
        }).join('')}
        </div>
        ${brands.length ? `<div class="brands home-brands">${brands.map((b) => `
          <a class="brand-tile" href="${esc(b.href)}" aria-label="${esc(b.label)}">${BRAND_LOGOS[b.id] || esc(b.label)}</a>`).join('')}</div>` : ''}

        <section class="popular">
          <div class="section-head"><h2>Most viewed</h2><a href="#/search?sort=popular">See all</a></div>
          <div class="card-row"></div>
        </section>

        <div class="section-head"><h2>New arrivals</h2><a href="#/search">See all</a></div>
        <div class="feed"></div>
      </div>`;

    el._onShow = mountBanners(el); // restart the countdown when coming back to the home page
    popularRow($('.popular', el));

    feed($('.feed', el), {}, emptyState('store', 'No items yet', 'Be the first to open a shop and list your clothing or phones.',
      '<a class="btn" href="#/me">Open my shop</a>'));
  }

  // What this phone searched for lately (newest first)
  const recents = {
    get: () => (saved.get('recent') || []).slice(0, 6),
    add(q) { if (q.length > 1) saved.set('recent', [q, ...recents.get().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6)); },
  };

  function searchPage(el, _m, query) {
    const { catalog, conditions, cities } = state.meta;
    const f = {
      q: query.get('q') || '', category: query.get('category') || '', sub: query.get('sub') || '',
      condition: query.get('condition') || '', city: query.get('city') || '',
      min: query.get('min') || '', max: query.get('max') || '', sort: query.get('sort') || '',
      brand: query.get('brand') || '',
    };
    const brandsFor = (sub) => (state.meta.brands && state.meta.brands[sub]) || [];
    const blocked = (f.category && isSoonCat(f.category) && catalog[f.category].label) || (isSoon(f.sub) && f.sub);
    if (f.sub && isSoon(f.sub)) f.sub = '';
    if (f.category && isSoonCat(f.category)) f.category = '';
    if (blocked) setTimeout(() => soonNote(blocked), 0);
    const soonChip = (label, cls = '') => `<button class="chip${cls} soon" data-soon="${esc(label)}" aria-disabled="true">${esc(label)}<span class="soon-badge">Soon</span></button>`;
    const sorts = [['', 'Newest'], ['price_asc', 'Lowest price'], ['price_desc', 'Highest price'], ['popular', 'Most viewed']];
    el.innerHTML = `
      ${topbar('Explore')}
      <div class="search"><svg class="i" viewBox="0 0 24 24">${ICONS.search}</svg>
        <input type="search" placeholder="Search phones and brands" value="${esc(f.q)}" enterkeyhint="search" autocomplete="off" aria-label="Search">
        <button class="clear" aria-label="Clear search" hidden>${icon('x')}</button>
        <button class="filter-btn" aria-label="Filters"></button></div>
      ${page(`
        <div class="chips recent-row" hidden></div>
        <div class="chips cats"></div>
        <div class="chips subs"></div>
        <div class="brands"></div>
        <div class="chips in-use"></div>
        <div class="results"></div>`)}`;

    const input = $('input', el);
    const results = $('.results', el);
    const filterBtn = $('.filter-btn', el);
    const clearBtn = $('.clear', el);

    function draw() {
      $('.cats', el).innerHTML = [['', 'All'], ...Object.entries(catalog).map(([k, c]) => [k, c.label])]
        .map(([k, l]) => (k && isSoonCat(k) ? soonChip(l)
          : `<button class="chip${f.category === k ? ' on' : ''}" data-cat="${k}">${l}</button>`)).join('');
      const subs = f.category ? catalog[f.category].subcategories : [];
      $('.subs', el).style.display = subs.length ? '' : 'none';
      $('.subs', el).innerHTML = subs.map((s) => (isSoon(s) ? soonChip(s, ' sm')
        : `<button class="chip sm${f.sub === s ? ' on' : ''}" data-sub="${esc(s)}">${esc(s)}</button>`)).join('');
      const brands = brandsFor(f.sub);
      if (!brands.some((b) => b.id === f.brand)) f.brand = '';
      $('.brands', el).style.display = brands.length ? '' : 'none';
      $('.brands', el).innerHTML = brands.map((b) => `
        <button class="brand-tile${f.brand === b.id ? ' on' : ''}" data-brand="${b.id}" aria-label="${esc(b.label)}">${BRAND_LOGOS[b.id] || esc(b.label)}</button>`).join('');
      // Filters in use: each one is a chip you can tap away
      const n = (v) => Number(v).toLocaleString('en-US');
      const inUse = [
        f.condition && ['condition', conditions[f.condition]],
        f.city && ['city', f.city],
        (f.min || f.max) && ['price', f.min && f.max ? `ETB ${n(f.min)} – ${n(f.max)}` : f.min ? `From ETB ${n(f.min)}` : `Up to ETB ${n(f.max)}`],
        f.sort && ['sort', (sorts.find(([k]) => k === f.sort) || [])[1]],
      ].filter((x) => x && x[1]);
      $('.in-use', el).hidden = !inUse.length;
      $('.in-use', el).innerHTML = inUse.map(([k, l]) => `<button class="chip sm off" data-off="${k}" aria-label="Remove filter: ${esc(l)}">${esc(l)}${icon('x')}</button>`).join('');
      filterBtn.classList.toggle('on', inUse.length > 0);
      filterBtn.innerHTML = `${icon('filter')}${inUse.length ? `<b>${inUse.length}</b>` : ''}`;
      clearBtn.hidden = !input.value;
      replaceQuery('/search', f);
      const narrowed = f.q || inUse.length;
      feed(results, f, emptyState('search', 'Nothing found', narrowed ? 'Try another word, or remove some filters.' : 'There is nothing here yet.',
        narrowed ? '<button class="btn light show-all">Show all items</button>' : '') + popularBlock, (box) => popularRow($('.popular', box)));
    }

    const recentRow = $('.recent-row', el);
    function drawRecent() {
      const list = recents.get();
      recentRow.hidden = document.activeElement !== input || Boolean(input.value) || !list.length;
      recentRow.innerHTML = list.map((q) => `<button class="chip sm recent" data-q="${esc(q)}">${icon('clock')}${esc(q)}</button>`).join('');
    }
    const search = (q) => { input.value = q; f.q = q; draw(); };
    recentRow.addEventListener('click', (e) => {
      const b = e.target.closest('[data-q]');
      if (b) { haptic(); recents.add(b.dataset.q); search(b.dataset.q); drawRecent(); }
    });
    $('.in-use', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-off]');
      if (!b) return;
      haptic();
      Object.assign(f, b.dataset.off === 'price' ? { min: '', max: '' } : { [b.dataset.off]: '' });
      draw();
    });
    results.addEventListener('click', (e) => {
      if (!e.target.closest('.show-all')) return;
      haptic();
      Object.assign(f, { category: '', sub: '', brand: '', condition: '', city: '', min: '', max: '', sort: '' });
      search('');
    });

    $('.cats', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      haptic();
      f.category = b.dataset.cat;
      f.sub = '';
      draw();
    });
    $('.subs', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-sub]');
      if (!b) return;
      haptic();
      f.sub = f.sub === b.dataset.sub ? '' : b.dataset.sub;
      draw();
    });
    $('.brands', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-brand]');
      if (!b) return;
      haptic();
      f.brand = f.brand === b.dataset.brand ? '' : b.dataset.brand;
      draw();
    });
    let t;
    input.addEventListener('input', () => {
      clearBtn.hidden = !input.value;
      drawRecent();
      clearTimeout(t);
      t = setTimeout(() => { f.q = input.value.trim(); draw(); }, 350);
    });
    input.addEventListener('change', () => recents.add(input.value.trim()));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    input.addEventListener('focus', drawRecent);
    input.addEventListener('blur', () => setTimeout(drawRecent, 200)); // late enough for a tap on a recent search
    clearBtn.addEventListener('click', () => { haptic(); clearTimeout(t); search(''); input.focus(); });

    filterBtn.addEventListener('click', () => {
      openSheet('Filters', `
        <div class="form">
          <div class="field"><div class="lab">Condition</div><div class="seg cond">
            ${[['', 'Any'], ...Object.entries(conditions)].map(([k, l]) => `<button data-v="${k}" class="${f.condition === k ? 'on' : ''}">${l}</button>`).join('')}
          </div></div>
          <div class="field"><div class="lab">Price in ETB</div><div class="row2">
            <input class="input min" type="text" inputmode="numeric" autocomplete="off" placeholder="Lowest" aria-label="Lowest price" value="${esc(f.min)}">
            <input class="input max" type="text" inputmode="numeric" autocomplete="off" placeholder="Highest" aria-label="Highest price" value="${esc(f.max)}"></div></div>
          <label class="field"><span class="lab">City</span><select class="input city"><option value="">All cities</option>
            ${cities.map((c) => `<option${f.city === c ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
          <div class="field"><div class="lab">Sort by</div><div class="pills sort">
            ${sorts.map(([k, l]) => `<button class="pill${f.sort === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></div>
        </div>
        <div class="foot"><button class="btn light reset">Reset</button><button class="btn apply">Show items</button></div>`,
      (sheet, close) => {
        const pick = (sel) => sheet.querySelector(sel).addEventListener('click', (e) => {
          const b = e.target.closest('[data-v]');
          if (!b) return;
          haptic();
          $$(`${sel} [data-v]`, sheet).forEach((x) => x.classList.toggle('on', x === b));
        });
        pick('.cond');
        pick('.sort');
        const min = amountInput($('.min', sheet));
        const max = amountInput($('.max', sheet));
        $('.reset', sheet).addEventListener('click', () => {
          Object.assign(f, { condition: '', city: '', min: '', max: '', sort: '' });
          close();
          draw();
        });
        $('.apply', sheet).addEventListener('click', () => {
          f.condition = $('.cond .on', sheet).dataset.v;
          f.sort = $('.sort .on', sheet).dataset.v;
          f.city = $('.city', sheet).value;
          const [lo, hi] = [min(), max()];
          f.min = String((lo && hi ? Math.min(lo, hi) : lo) || '');
          f.max = String((lo && hi ? Math.max(lo, hi) : hi) || '');
          close();
          draw();
        });
      });
    });

    draw();
    if (query.get('focus')) setTimeout(() => input.focus(), 250);
  }

  // Item page gallery: shows the small photo the phone already has (from the list) at once,
  // then swaps in the sharp photo once it has fully loaded, so a photo never paints half-way.
  const galleryHtml = (imgs) => imgs.map((src, i) => (src
    ? `<img src="${esc(thumbUrl(src))}" data-full="${esc(src)}" alt="" decoding="async"${i > 1 ? ' loading="lazy"' : ''}>`
    : noimg())).join('');
  function sharpen(img) {
    if (!img || img.dataset.sharp) return;
    img.dataset.sharp = '1';
    const full = img.dataset.full;
    if (!full || img.getAttribute('src') === full) return;
    const pre = new Image();
    pre.src = full;
    (pre.decode ? pre.decode() : new Promise((res, rej) => { pre.onload = res; pre.onerror = rej; }))
      .then(() => { if (img.isConnected) img.src = full; })
      .catch(() => {});
  }

  // Parts of the item page that are drawn from the list first and redrawn with full details
  function itemMain(p, shop) {
    const { catalog, conditions } = state.meta;
    return `
      <div class="detail-head">
        <div class="eyebrow">${esc(catalog[p.category]?.label)} · ${esc(p.subcategory)}</div>
        <h1>${esc(p.title)}</h1>
      </div>
      <div class="price-row">${price(p.price, 'price-big')}${shop.is_sample && shop.loaded ? contactDots(shop, p) : ''}</div>
      ${p.status === 'sold' ? '<span class="status sold">Sold</span>' : ''}
      ${p.status === 'hidden' ? '<span class="status hidden">Removed by Waga</span>' : ''}
      <div class="facts">
        <div><small>Condition</small><b>${esc(conditions[p.condition])}</b></div>
        ${p.brand ? `<div><small>Brand</small><b>${esc(p.brand)}</b></div>` : ''}
        <div><small>Location</small><b>${esc(shop.city)}</b></div>
      </div>
      ${p.sizes.length ? `<span class="label">Available sizes</span><div class="pills">${p.sizes.map((s) => `<span class="pill">${esc(s)}</span>`).join('')}</div>` : ''}

      <div class="offer-slot"></div>
      <a class="shop-row" href="#/shop/${shop.id}">
        ${avatar(shop)}
        <div class="info"><b><span>${esc(shop.name)}</span>${shop.status === 'active' && !shop.is_sample ? icon('verified') : ''}</b>
          <small>${esc(shop.city)}${shop.listings == null ? '' : ` · ${shop.listings} item${shop.listings === 1 ? '' : 's'}`}</small></div>
        <span class="pill-btn">View shop</span>
      </a>`;
  }
  function itemMore(p) {
    return `${p.description ? `<div class="section-head"><h2>Description</h2></div><p class="desc">${esc(p.description)}</p>` : ''}
      <div class="muted-line"><span>${icon('clock')}${ago(p.created_at)}</span><span>${icon('eye')}${p.views} view${p.views === 1 ? '' : 's'}</span></div>`;
  }

  async function productPage(el, [id]) {
    const quick = state.items[id];
    const details = api(`/products/${id}`);
    const { appLink } = state.meta;
    const shareBtn = appLink
      ? `<button class="circle-btn share" aria-label="Share">${icon('share')}</button>` : '';

    let p = quick;
    let shop;
    let isOwner = false;
    let myOffer = null; // my open offer for this item
    if (!quick) {
      el.innerHTML = `<div class="gallery-wrap"><div class="skel" style="aspect-ratio:1/1.04;border-radius:0"></div><div class="float">${backBtn()}</div></div>
        ${page('<i class="skel" style="height:26px;width:80%"></i><i class="skel" style="height:34px;width:55%;margin:16px 0 22px"></i><i class="skel" style="height:72px"></i>', 'item-sheet')}`;
      ({ product: p, shop, isOwner, myOffer } = await details);
      Object.assign(p, {
        full: true, shop_name: shop.name, city: shop.city, sample: shop.is_sample,
        shop_logo: shop.logo, shop_phone: shop.phone, shop_telegram: shop.telegram,
      });
      state.items[p.id] = p;
      if (p.is_fav) state.favs.add(p.id);
    } else {
      // From the list: everything but the shop details, which follow in a moment
      shop = {
        id: p.shop_id, name: p.shop_name, city: p.city, is_sample: p.sample, status: 'active', listings: null,
        logo: p.shop_logo || '', phone: p.shop_phone || '', telegram: p.shop_telegram || '',
      };
    }
    const quickShop = shop; // what the page first showed
    const quickLoaded = !quick || p.shop_phone !== undefined; // older saved lists have no shop contact
    const imgs = p.images.length ? p.images : [null];

    el.innerHTML = `
      <div class="gallery-wrap">
        <div class="gallery">${galleryHtml(imgs)}</div>
        ${imgs.length > 1 ? `<div class="dots">${imgs.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
        <div class="float">${backBtn()}<span class="gap"></span>${shareBtn}
          <button class="fav-btn${state.favs.has(p.id) ? ' on' : ''}" data-fav="${p.id}" aria-label="Save item">${icon('heart')}</button></div>
      </div>
      ${page(`
        <div class="item-main">${itemMain(p, { ...shop, loaded: quickLoaded })}</div>
        <div class="item-banners">${bannersBlock(true)}</div>
        <div class="item-more">${itemMore(p)}</div>

        <div class="section-head"><h2>You may also like</h2><a href="#/search?category=${p.category}&sub=${encodeURIComponent(p.subcategory)}">See all</a></div>
        <div class="similar"><div class="grid">${skeletons(2)}</div></div>`, `item-sheet${shop.is_sample ? ' no-bar' : ''}`)}`;

    // "Make an offer" (the owner of the item doesn't get it), or the offer I already made
    const drawOffer = () => {
      const on = state.meta.offers && p.status === 'active' && !isOwner && state.meta.shop?.id !== p.shop_id;
      $('.offer-slot', el).innerHTML = !on ? ''
        : myOffer ? `<a class="btn block soft" href="#/offers">${icon('check')}Your offer: ${money(myOffer.price)}</a>`
          : `<button class="btn block ${shop.is_sample ? 'dark' : 'light'} make-offer">${icon('tag')}Make an offer</button>`;
    };
    drawOffer();
    $('.item-main', el).addEventListener('click', (e) => { if (e.target.closest('.make-offer')) { haptic(); offerSheet(p, (amount) => { myOffer = { price: amount }; drawOffer(); }); } });

    // Gallery dots
    mountBanners($('.item-banners', el)); // banner carousel under the shop card

    const gal = $('.gallery', el);
    const gdots = $$('.gallery-wrap .dots i', el);
    const gimgs = $$('img', gal);
    sharpen(gimgs[0]);
    gal.addEventListener('scroll', () => {
      const i = Math.round(gal.scrollLeft / gal.clientWidth);
      gdots.forEach((d, j) => d.classList.toggle('on', i === j));
      sharpen(gimgs[i]);
      sharpen(gimgs[i + 1]);
    }, { passive: true });

    $('.share', el)?.addEventListener('click', () => {
      const link = `${appLink}?startapp=p_${p.id}`;
      openLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`${p.title} — ${money(p.price)} on Waga`)}`);
    });

    // Similar items
    api(`/products?${new URLSearchParams({ category: p.category, sub: p.subcategory, limit: 7 })}`).then((r) => {
      const items = r.items.filter((x) => x.id !== p.id).slice(0, 6);
      const box = $('.similar', el);
      if (!items.length) { box.previousElementSibling.remove(); box.remove(); return; }
      box.innerHTML = `<div class="grid">${items.map(card).join('')}</div>`;
    }).catch(() => {});

    if (quick) {
      // Fill in the shop details (and anything that changed since the list was loaded)
      let r;
      try {
        r = await details;
      } catch (err) {
        if (!el.isConnected) return;
        el.innerHTML = errorPage(err);
        return;
      }
      if (!el.isConnected) return; // the buyer already left this page
      ({ product: p, shop, isOwner, myOffer } = r);
      Object.assign(p, {
        full: true, shop_name: shop.name, city: shop.city, sample: shop.is_sample,
        shop_logo: shop.logo, shop_phone: shop.phone, shop_telegram: shop.telegram,
      });
      state.items[p.id] = p;
      if (p.is_fav) { state.favs.add(p.id); syncFavs(el); }
      // Redraw the top part only if something visible changed; otherwise just add the item count
      const before = itemMain(quick, { ...quickShop, loaded: quickLoaded, listings: null });
      const after = itemMain(p, { ...shop, loaded: true, listings: null });
      if (before !== after) $('.item-main', el).innerHTML = itemMain(p, { ...shop, loaded: true });
      else $('.shop-row small', el).textContent = `${shop.city} · ${shop.listings} item${shop.listings === 1 ? '' : 's'}`;
      drawOffer();
      $('.item-more', el).innerHTML = itemMore(p);
      if (JSON.stringify(p.images) !== JSON.stringify(quick.images)) {
        gal.innerHTML = galleryHtml(p.images.length ? p.images : [null]);
        gimgs.splice(0, gimgs.length, ...$$('img', gal));
        sharpen(gimgs[0]);
      }
    }

    // Bottom action bar
    let bar;
    if (shop.is_sample) {
      return; // sample items: no bottom bar (the Telegram / Call buttons are on the page)
    } else if (isOwner) {
      bar = `<div class="tot"><small>Your item</small>${price(p.price)}</div>
        <a class="btn" href="#/sell/${p.id}">${icon('edit')}Edit item</a>`;
    } else {
      const call = shop.phone ? `<a class="btn round" href="tel:${esc(shop.phone.replace(/\s/g, ''))}" aria-label="Call seller">${icon('phone')}</a>` : '';
      const msg = shop.telegram
        ? `<button class="btn msg">${icon('send')}Message</button>`
        : `<a class="btn" href="tel:${esc(shop.phone.replace(/\s/g, ''))}">${icon('phone')}Call seller</a>`;
      bar = `<div class="tot"><small>Price</small>${price(p.price)}</div>${shop.telegram ? call : ''}${msg}`;
    }
    const barEl = attachBar(el, bar, 'actionbar');
    $('.msg', barEl)?.addEventListener('click', () => contactSeller(p, shop.telegram));
  }

  async function shopPage(el, [id]) {
    el.innerHTML = `${topbar('Shop')}${page(`<div class="shop-hero"><div class="avatar"></div></div>
      <i class="skel" style="height:26px;width:50%;margin:0 auto 26px"></i><div class="grid">${skeletons(4)}</div>`, 'shop-sheet')}`;
    const { shop, products } = await api(`/shops/${id}`);
    const phone = shop.phone.replace(/\s/g, '');
    const count = `${products.length} item${products.length === 1 ? '' : 's'}`;
    el.innerHTML = `
      ${topbar('Shop')}
      ${page(`
        <div class="shop-hero">
          ${avatar(shop)}
          <h1>${esc(shop.name)}${shop.is_sample ? '' : icon('verified')}</h1>
          <div class="sub">${esc(shop.city)} · ${count}</div>
          ${shop.description ? `<p>${esc(shop.description)}</p>` : ''}
          ${shop.is_sample ? (contactDots(shop) || `<div class="row"><a class="btn" href="#/me">${icon('store')}Sell on Waga</a></div>`) : `<div class="row">
            ${phone ? `<a class="btn ${shop.telegram ? 'light' : ''}" href="tel:${esc(phone)}">${icon('phone')}Call</a>` : ''}
            ${shop.telegram ? `<button class="btn msg">${icon('send')}Message</button>` : ''}
          </div>`}
        </div>
        <div class="section-head"><h2>All items</h2></div>
        ${products.length ? `<div class="grid">${products.map((p) => card({ ...p, city: shop.city, sample: shop.is_sample })).join('')}</div>`
          : emptyState('tag', 'No items yet', 'This shop has not listed anything yet.')}`, 'shop-sheet')}`;
    $('.msg', el)?.addEventListener('click', () => openLink(`https://t.me/${shop.telegram}`));
  }

  async function savedPage(el) {
    el.innerHTML = `${topbar('Saved')}${page(`<div class="grid">${skeletons(4)}</div>`)}`;
    const { items } = await api('/favorites');
    const offersLink = state.meta.offers ? `<a class="shop-row offers-link" href="#/offers"><div class="avatar">${icon('tag')}</div>
      <div class="info"><b>My offers</b><small>Prices you offered to sellers</small></div>${rowGo}</a>` : '';
    const drawEmpty = () => {
      $('.saved-list', el).innerHTML = emptyState('heart', 'Nothing saved yet', 'Tap the heart on any item to keep it here.', '<a class="btn" href="#/search">Browse items</a>') + popularBlock;
      popularRow($('.popular', el));
    };
    el.innerHTML = `${topbar('Saved')}${page(`${offersLink}<div class="saved-list">${items.length ? `<div class="grid">${items.map(card).join('')}</div>` : ''}</div>`)}`;
    if (!items.length) drawEmpty();
    // Taking the heart off here takes the card away
    el.addEventListener('click', (e) => {
      const b = e.target.closest('.grid [data-fav]');
      if (!b || !b.classList.contains('on')) return;
      setTimeout(() => { b.closest('.card')?.remove(); if (!$('.grid .card', el)) drawEmpty(); }, 150);
    }, true);
  }

  // ── Offers: tell all sellers what I would pay ──────────────
  // Days are Ethiopian days (UTC+3), written like "2026-12-11"
  const ethDay = (ms) => new Date(ms + 3 * 3600 * 1000).toISOString().slice(0, 10);
  const inDays = (n) => ethDay(Date.now() + n * 24 * 3600 * 1000);
  const dayName = (day) => new Date(`${day}T12:00:00Z`)
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
  const lastDay = (deadline) => dayName(ethDay(Date.parse(deadline) - 1000)); // a deadline is the end of a day

  // Telegram asks the shopper to share their number and confirms it is theirs.
  // Returns false if they said no.
  async function verifyPhone() {
    let proof = { devPhone: '+251911000111' }; // in a browser (DEV_MODE only)
    if (inTelegram) {
      if (!tg.requestContact || !tg.isVersionAtLeast('6.9')) throw new Error('Please update Telegram, then try again.');
      const shared = await new Promise((resolve) => {
        try { tg.requestContact((ok, res) => resolve(ok ? (res || {}) : null)); } catch { resolve(null); }
      });
      if (!shared) return false;
      proof = { response: shared.response || '' };
    }
    let r = await api('/me/phone', { method: 'POST', body: proof });
    // The bot gets the number too; that can take a few seconds
    for (let i = 0; !r.verified && i < 10; i++) {
      await new Promise((ok) => setTimeout(ok, 1000));
      r = await api('/me/phone');
    }
    if (!r.verified) throw new Error('Telegram has not confirmed your number yet. Please try again.');
    Object.assign(state.meta.user, { hasPhone: true, phoneVerified: true });
    saved.set('meta', state.meta);
    return true;
  }

  // sent(amount): called once the offer is out
  function offerSheet(p, sent) {
    if (state.meta.user.phoneVerified) return offerForm(p, sent);
    openSheet('Verify your phone', `
      <p class="sheet-note">Share your number once, so sellers can call you about your offers. Only shops registered on Waga can see it.</p>
      <div class="foot"><button class="btn share-phone">${icon('phone')}Share my phone</button></div>`,
    (sheet, close) => {
      const btn = $('.share-phone', sheet);
      btn.addEventListener('click', async () => {
        busy(btn);
        try {
          if (await verifyPhone()) { hapticOk(); close(); offerForm(p, sent); return; }
        } catch (err) { toast(err.message, true); }
        busy(btn, false);
      });
    });
  }

  function offerForm(p, sent) {
    const { conditions, offers } = state.meta;
    const days = [[0, 'Today'], [1, 'Tomorrow'], [3, '3 days'], [7, '1 week']];
    const f = { condition: p.condition, until: inDays(3) };
    openSheet('Make an offer', `
      <div class="sheet-item"><div class="th">${p.images[0] ? thumbImg(p.images[0]) : noimg()}</div>
        <div><b>${esc(p.title)}</b><small>Listed at ${money(p.price)}</small></div></div>
      <div class="form">
        <label class="field price-field"><span class="lab">Your price</span><div class="prefix"><span>ETB</span>
          <input class="input amount" type="text" inputmode="numeric" autocomplete="off" placeholder="0"></div></label>
        <div class="field"><div class="lab">Condition</div><div class="seg cond">
          ${Object.entries(conditions).map(([k, l]) => `<button data-v="${k}" class="${f.condition === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="field day-field"><div class="lab">Deadline</div>
          <div class="pills days">${days.map(([n, l]) => `<button class="pill" data-day="${inDays(n)}">${l}</button>`).join('')}
            <button class="pill" data-day="">Other day</button></div>
          <input class="input other-day" type="date" min="${inDays(0)}" max="${inDays(offers.maxDays)}" aria-label="Deadline" hidden>
          <div class="hint until"></div></div>
      </div>
      <div class="foot"><button class="btn send-offer">${icon('send')}Send offer</button></div>`,
    (sheet, close) => {
      const amount = amountInput($('.amount', sheet));
      const other = $('.other-day', sheet);
      const draw = () => {
        $$('[data-day]', sheet).forEach((b) => b.classList.toggle('on', other.hidden ? b.dataset.day === f.until : !b.dataset.day));
        $('.until', sheet).textContent = f.until ? `Sellers see your offer until the end of ${dayName(f.until)}.` : 'Choose a day.';
      };
      $('.cond', sheet).addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        haptic();
        f.condition = b.dataset.v;
        $$('.cond [data-v]', sheet).forEach((x) => x.classList.toggle('on', x === b));
      });
      $('.days', sheet).addEventListener('click', (e) => {
        const b = e.target.closest('[data-day]');
        if (!b) return;
        haptic();
        other.hidden = Boolean(b.dataset.day);
        f.until = b.dataset.day || other.value;
        draw();
      });
      other.addEventListener('change', () => { f.until = other.value; draw(); });
      const btn = $('.send-offer', sheet);
      btn.addEventListener('click', async () => {
        if (!amount()) { flagField($('.price-field', sheet), 'Please enter your price.'); return; }
        if (!f.until) { flagField($('.day-field', sheet), 'Please choose a day.'); return; }
        busy(btn);
        try {
          await api('/offers', { method: 'POST', body: { productId: p.id, price: amount(), condition: f.condition, until: f.until } });
          close();
          sent?.(amount());
          doneSheet({
            title: 'Offer sent',
            text: `Sellers on Waga can see your offer of <b>${money(amount())}</b> until the end of <b>${dayName(f.until)}</b>.`,
            main: { label: 'See my offers', href: '#/offers' },
            other: { label: 'Keep looking' },
          });
        } catch (err) {
          toast(err.message, true);
          busy(btn, false);
        }
      });
      draw();
    });
  }

  async function offersPage(el) {
    if (!$('.offer', el)) el.innerHTML = `${topbar('My offers')}${page('<i class="skel" style="height:190px;margin-bottom:14px"></i><i class="skel" style="height:190px"></i>')}`;
    const { offers } = await api('/me/offers');
    const STATUS = { deadline: 'Ended', shopper: 'Cancelled', admin: 'Removed by Waga' };
    const row = (o) => {
      const open = o.status === 'open';
      const n = o.sellers.length;
      return `<div class="panel offer${open ? '' : ' past'}" data-id="${o.id}">
        <a class="top"${o.product_id ? ` href="#/p/${o.product_id}"` : ''}>
          <div class="th">${o.image ? thumbImg(o.image) : noimg()}</div>
          <div class="info"><b>${esc(o.title)}</b>${price(o.price)}
            <small>${esc(state.meta.conditions[o.condition])}${open ? ` · until ${lastDay(o.deadline)}` : o.closed_reason === 'shopper' || o.closed_reason === 'admin' ? '' : ` · ended ${lastDay(o.deadline)}`}</small>
            ${open ? '' : `<span class="status sold">${STATUS[o.closed_reason] || 'Ended'}</span>`}</div></a>
        ${n || open ? `<div class="seen">${icon(n ? 'phone' : 'clock')}${n ? `${n} seller${n === 1 ? ' has' : 's have'} your number` : 'No seller has opened your number yet'}</div>` : ''}
        ${o.sellers.map((v) => `<div class="seller"><div class="avatar sm">${initial(v.name)}</div><span><b>${esc(v.name)}</b><small>${ago(v.at)}</small></span>
            ${v.reported ? '<small>Reported</small>' : `<button class="pill-btn" data-report="${v.id}">Report</button>`}</div>`).join('')}
        ${open ? '<button class="btn block light cancel">Cancel offer</button>' : ''}
      </div>`;
    };
    const group = (title, list) => (list.length ? `<div class="section-head"><h2>${title}</h2><span class="count">${list.length}</span></div>${list.map(row).join('')}` : '');
    el.innerHTML = `${topbar('My offers')}${page(offers.length
      ? group('Open', offers.filter((o) => o.status === 'open')) + group('Past', offers.filter((o) => o.status !== 'open'))
      : emptyState('tag', 'No offers yet', 'Open an item and tap “Make an offer” to tell sellers your price.', '<a class="btn" href="#/search">Browse items</a>') + popularBlock)}`;
    if (!offers.length) popularRow($('.popular', el));

    el.onclick = async (e) => {
      const box = e.target.closest('[data-id]');
      const o = box && offers.find((x) => x.id === Number(box.dataset.id));
      const rep = e.target.closest('[data-report]');
      if (rep) return reportSheet(o, o.sellers.find((v) => v.id === Number(rep.dataset.report)), () => offersPage(el));
      const cancel = e.target.closest('.cancel');
      if (!cancel || !(await confirmBox('Cancel this offer? Sellers will no longer see it.'))) return;
      busy(cancel);
      try {
        await api(`/me/offers/${o.id}/cancel`, { method: 'POST' });
        toast('Offer cancelled');
        offersPage(el);
      } catch (err) {
        toast(err.message, true);
        busy(cancel, false);
      }
    };
  }

  function reportSheet(o, seller, done) {
    openSheet(`Report ${seller.name}`, `
      <div class="form">
        <div class="field reason-field"><div class="lab">What happened?</div><div class="pills reasons">
          ${Object.entries(state.meta.offers.reasons).map(([k, l]) => `<button class="pill" data-v="${k}">${esc(l)}</button>`).join('')}</div></div>
        <label class="field"><span class="lab">Tell us more <i>(optional)</i></span><textarea class="input" maxlength="1000"></textarea></label>
      </div>
      <div class="foot"><button class="btn send-report">Send to Waga</button></div>`,
    (sheet, close) => {
      let reason = '';
      $('.reasons', sheet).addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        haptic();
        reason = b.dataset.v;
        $$('.reasons [data-v]', sheet).forEach((x) => x.classList.toggle('on', x === b));
      });
      const btn = $('.send-report', sheet);
      btn.addEventListener('click', async () => {
        if (!reason) { flagField($('.reason-field', sheet), 'Please choose what happened.'); return; }
        busy(btn);
        try {
          await api(`/me/offers/${o.id}/complaint`, { method: 'POST', body: { shopId: seller.id, reason, note: $('textarea', sheet).value } });
          hapticOk();
          toast('Sent. Waga will look into it.');
          close();
          done();
        } catch (err) {
          toast(err.message, true);
          busy(btn, false);
        }
      });
    });
  }

  // ── Seller pages ───────────────────────────────────────────
  async function mePage(el) {
    el.innerHTML = `${topbar('My shop')}${page('<i class="skel" style="height:108px;margin-bottom:14px"></i><i class="skel" style="height:76px;margin-bottom:14px"></i><i class="skel" style="height:54px;border-radius:99px"></i>')}`;
    const data = await api('/me/shop');
    if (!data.shop) return noShopScreen(el);

    const { shop, products, stats } = data;
    state.meta.shop = { id: shop.id, name: shop.name, status: shop.status };
    const tabs = [['active', 'Active'], ['sold', 'Sold']];
    if (products.some((p) => p.status === 'hidden')) tabs.push(['hidden', 'Removed']);
    let tab = 'active';

    el.innerHTML = `
      ${topbar('My shop', { right: `<a class="circle-btn" href="#/me/edit" aria-label="Edit shop">${icon('edit')}</a>` })}
      ${page(`
        <div class="panel me-head">
          ${avatar(shop, 'lg')}
          <div class="info"><h2>${esc(shop.name)}</h2>
            <div>${esc(shop.city)}${shop.telegram ? ` · @${esc(shop.telegram)}` : ''}</div>
            <span class="status ${shop.status}">${{ active: 'Live', pending: 'Waiting for approval', disabled: 'Deactivated' }[shop.status]}</span></div>
          ${shop.status === 'active' ? `<a class="pill-btn" href="#/shop/${shop.id}">View</a>` : ''}
        </div>
        ${shop.status === 'pending' ? `<div class="notice pending">${icon('clock')}<div><b>Your shop is being reviewed</b>
          Buyers will see your items as soon as Waga approves your shop. You can add items now.</div></div>` : ''}
        ${shop.status === 'disabled' ? `<div class="notice disabled">${icon('ban')}<div><b>Your shop is deactivated</b>
          Your items are hidden from buyers. Please contact Waga support.</div></div>` : ''}
        <div class="stats">
          <div><b>${stats.listings}</b><small>Active</small></div>
          <div><b>${stats.sold}</b><small>Sold</small></div>
          <div><b>${Number(stats.views).toLocaleString('en-US')}</b><small>Views</small></div>
        </div>
        ${shop.status !== 'disabled' ? `<a class="btn block" href="#/sell">${icon('plus')}Add new item</a>` : ''}
        ${data.sellersChannel ? `<button class="shop-row join"><div class="avatar">${icon('tag')}</div>
          <div class="info"><b>Shoppers' offers</b><small>See what shoppers want to pay, in the private sellers channel</small></div>${rowGo}</button>` : ''}
        <div class="section-head"><h2>My items</h2></div>
        <div class="chips tabs"></div>
        <div class="list"></div>`)}`;

    $('.join', el)?.addEventListener('click', () => { haptic('medium'); openLink(data.sellersChannel); });

    function drawList() {
      $('.tabs', el).innerHTML = tabs.map(([k, l]) => {
        const n = products.filter((p) => p.status === k).length;
        return `<button class="chip sm${tab === k ? ' on' : ''}" data-tab="${k}">${l} · ${n}</button>`;
      }).join('');
      const list = products.filter((p) => p.status === tab);
      $('.list', el).innerHTML = list.length ? list.map((p) => `
        <div class="panel row-item" data-id="${p.id}">
          <a class="top" href="#/p/${p.id}"><div class="th">${p.images[0] ? thumbImg(p.images[0]) : noimg()}</div>
            <div class="info"><b>${esc(p.title)}</b>${price(p.price)}
              <small>${icon('eye')}${p.views} view${p.views === 1 ? '' : 's'} · ${ago(p.created_at)}</small></div></a>
          <div class="acts">
            ${p.status === 'hidden' ? '' : `
              <button class="ok" data-act="toggle">${icon(p.status === 'active' ? 'check' : 'undo')}${p.status === 'active' ? 'Mark as sold' : 'Sell again'}</button>
              <a href="#/sell/${p.id}">${icon('edit')}Edit</a>`}
            <button data-act="delete">${icon('trash')}Delete</button>
          </div>
        </div>`).join('')
        : emptyState(tab === 'active' ? 'tag' : 'check', tab === 'active' ? 'No active items' : 'Nothing here',
          tab === 'active' ? 'Add your first item. It only takes a minute.' : 'Items you mark as sold will show here.');
    }

    $('.tabs', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) { haptic(); tab = b.dataset.tab; drawList(); }
    });
    $('.list', el).addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const id = Number(b.closest('[data-id]').dataset.id);
      const p = products.find((x) => x.id === id);
      try {
        if (b.dataset.act === 'toggle') {
          const status = p.status === 'active' ? 'sold' : 'active';
          await api(`/me/products/${id}`, { method: 'PATCH', body: { status } });
          p.status = status;
          hapticOk();
          toast(status === 'sold' ? 'Marked as sold' : 'Back on sale');
        } else {
          if (!(await confirmBox(`Delete “${p.title}”? This cannot be undone.`))) return;
          await api(`/me/products/${id}`, { method: 'DELETE' });
          products.splice(products.indexOf(p), 1);
          toast('Item deleted');
        }
        cache.clear();
        stats.listings = products.filter((x) => x.status === 'active').length;
        stats.sold = products.filter((x) => x.status === 'sold').length;
        $$('.stats b', el)[0].textContent = stats.listings;
        $$('.stats b', el)[1].textContent = stats.sold;
        drawList();
      } catch (err) {
        toast(err.message, true);
      }
    });
    drawList();
  }

  // Shops are registered by the Waga team; here people ask for a shop or enter their shop code.
  function noShopScreen(el) {
    const { support } = state.meta;
    el.innerHTML = `
      ${topbar('My shop')}
      ${page(`
        <div class="hero-sell">
          <h2>Sell on Waga</h2>
          <p>Our team opens your shop for free. Tell us what you sell and we'll do the rest.</p>
          <div class="steps"><div><i>1</i>Message Waga on Telegram</div><div><i>2</i>We register your shop</div><div><i>3</i>You add your items</div></div>
          <img src="/assets/logo-192.webp" alt="">
        </div>
        ${support ? `<button class="btn block dark contact">${icon('send')}Contact Waga</button>` : ''}
        <div class="panel claim-box">
          <b>Already registered?</b>
          <p>Your shop appears here automatically. If it doesn't, enter the shop code Waga gave you.</p>
          <div class="code-row">
            <input class="input" maxlength="8" placeholder="Shop code" aria-label="Shop code" autocapitalize="characters" autocomplete="off" spellcheck="false">
            <button class="btn ${support ? 'light' : ''} claim">Link shop</button>
          </div>
        </div>`)}`;
    $('.contact', el)?.addEventListener('click', () => { haptic('medium'); openLink(`https://t.me/${support}`); });
    const input = $('.claim-box input', el);
    const btn = $('.claim', el);
    const claim = async () => {
      const code = input.value.trim();
      if (!code) { input.focus(); return; }
      busy(btn);
      try {
        const r = await api('/me/claim', { method: 'POST', body: { code } });
        state.meta.shop = { id: r.shop.id, name: r.shop.name, status: r.shop.status };
        cache.clear();
        hapticOk();
        toast(`Welcome, ${r.shop.name}!`);
        await mePage(el);
      } catch (err) {
        toast(err.message, true);
        busy(btn, false);
      }
    };
    btn.addEventListener('click', claim);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') claim(); });
  }

  async function shopEditPage(el) {
    const { shop } = await api('/me/shop');
    if (!shop) return go('#/me');
    shopForm(el, shop);
  }

  // Shop owners can update their own shop details
  function shopForm(el, s) {
    const { cities } = state.meta;
    let logo = s.logo;

    el.innerHTML = `
      ${topbar('Edit shop')}
      ${page(`<form class="form" novalidate>
        <button type="button" class="logo-pick"><div class="avatar lg logo">${logo ? `<img src="${esc(logo)}" alt="">` : icon('camera')}</div>
          <span><b>${logo ? 'Change logo' : 'Add a logo'}</b><small>A clear logo helps buyers trust you.</small></span></button>
        <label class="field f-name"><span class="lab">Shop name</span><input class="input" name="name" maxlength="60" placeholder="e.g. Bole Fashion House" value="${esc(s.name)}"></label>
        <label class="field f-city"><span class="lab">City</span><select class="input" name="city"><option value="">Choose your city</option>
          ${cities.map((c) => `<option${s.city === c ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="field f-phone"><span class="lab">Phone number</span><input class="input" name="phone" type="tel" inputmode="tel" placeholder="09 11 22 33 44" value="${esc(s.phone)}"></label>
        <label class="field"><span class="lab">Telegram username <i>(buyers message you here)</i></span>
          <div class="prefix"><span>t.me/</span><input class="input" name="telegram" placeholder="yourname" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(s.telegram)}"></div></label>
        <label class="field"><span class="lab">About your shop <i>(optional)</i></span><textarea class="input" name="description" maxlength="500" placeholder="What do you sell? Where can buyers find you?">${esc(s.description)}</textarea></label>
      </form>`)}`;

    const logoBtn = $('.logo', el);
    $('.logo-pick', el).addEventListener('click', async () => {
      const [file] = await pickFiles(false);
      if (!file) return;
      logoBtn.classList.add('photo', 'loading');
      try {
        logo = await uploadImage(file, { max: 600, thumb: false });
        logoBtn.innerHTML = `<img src="${esc(logo)}" alt="">`;
        $('.logo-pick b', el).textContent = 'Change logo';
      } catch (err) {
        toast(err.message, true);
      }
      logoBtn.classList.remove('photo', 'loading');
    });

    const submit = $('button', attachBar(el, '<button class="btn">Save changes</button>', 'sticky-submit'));
    submit.addEventListener('click', async () => {
      const fd = Object.fromEntries(new FormData($('form', el)));
      if (fd.name.trim().length < 2) return flagField($('.f-name', el), 'Please enter the shop name.');
      if (!fd.city) return flagField($('.f-city', el), 'Please choose a city.');
      if (fd.phone.replace(/\D/g, '').length < 9) return flagField($('.f-phone', el), 'Please enter a valid phone number.');
      busy(submit);
      try {
        const r = await api('/me/shop', { method: 'PUT', body: { ...fd, logo } });
        state.meta.shop = { id: r.shop.id, name: r.shop.name, status: r.shop.status };
        cache.clear();
        hapticOk();
        toast('Shop updated');
        back();
      } catch (err) {
        toast(err.message, true);
      } finally {
        busy(submit, false);
      }
    });
  }

  async function productFormPage(el, [id]) {
    const { conditions } = state.meta;
    // Coming-soon types (and categories with no open types) can't be listed yet
    const catalog = Object.fromEntries(Object.entries(state.meta.catalog)
      .filter(([k]) => !isSoonCat(k))
      .map(([k, c]) => [k, { ...c, subcategories: c.subcategories.filter((s) => !isSoon(s)) }]));
    if (!state.meta.shop) { go('#/me'); return; }
    let p = { category: Object.keys(catalog)[0], subcategory: '', title: '', price: '', condition: 'new', brand: '', sizes: [], description: '', images: [] };
    if (id) {
      el.innerHTML = `${topbar('Edit item')}${page('<i class="skel" style="height:120px;margin-bottom:22px"></i><i class="skel" style="height:54px;margin-bottom:22px"></i><i class="skel" style="height:54px"></i>')}`;
      const r = await api(`/products/${id}`);
      if (!r.isOwner) throw new Error('You can only edit your own items.');
      p = r.product;
    }
    const images = p.images.map((url) => ({ url }));
    const sizes = new Set(p.sizes);

    el.innerHTML = `
      ${topbar(id ? 'Edit item' : 'New item')}
      ${page(`<div class="form">
        <div class="field f-photos"><div class="lab">Photos</div><div class="photos"></div></div>
        ${Object.keys(catalog).length > 1 ? `<div class="field"><div class="lab">Category</div><div class="seg cat">
          ${Object.entries(catalog).map(([k, c]) => `<button type="button" data-v="${k}">${c.label}</button>`).join('')}</div></div>` : ''}
        <div class="field f-sub"><div class="lab">Type</div><div class="pills sub"></div></div>
        <label class="field f-title"><span class="lab">Title</span><input class="input" name="title" maxlength="80" placeholder="e.g. iPhone 13 Pro 256GB" value="${esc(p.title)}"></label>
        <label class="field f-price"><span class="lab">Price</span><div class="prefix"><span>ETB</span>
          <input class="input amount" name="price" type="text" inputmode="numeric" autocomplete="off" placeholder="0" value="${esc(p.price)}"></div></label>
        <div class="field"><div class="lab">Condition</div><div class="seg cond">
          ${Object.entries(conditions).map(([k, l]) => `<button type="button" data-v="${k}">${l}</button>`).join('')}</div></div>
        <label class="field"><span class="lab">Brand <i>(optional)</i></span><input class="input" name="brand" maxlength="40" placeholder="e.g. Samsung" value="${esc(p.brand)}"></label>
        <div class="field sizes-field"><div class="lab">Available sizes <i>(optional)</i></div><div class="pills sizes"></div></div>
        <label class="field"><span class="lab">Description <i>(optional)</i></span>
          <textarea class="input" name="description" maxlength="2000" placeholder="Colour, storage, battery health, what's in the box">${esc(p.description)}</textarea></label>
      </div>`)}`;
    const amount = amountInput($('[name="price"]', el));

    function drawPhotos() {
      $('.photos', el).innerHTML = images.map((im, i) => `
        <div class="photo${im.loading ? ' loading' : ''}">
          ${im.url ? `<img src="${esc(im.url)}" alt="">` : ''}${im.preview ? `<img src="${im.preview}" alt="">` : ''}
          ${i === 0 && !im.loading ? '<span class="cover">Cover</span>' : ''}
          ${im.loading ? '' : `<button class="x" data-rm="${i}" aria-label="Remove photo">${icon('x')}</button>`}
        </div>`).join('') + (!images.length
        ? `<button class="photo add first"><span class="avatar">${icon('camera')}</span>Add photos<small>Up to 6. The first one is the cover.</small></button>`
        : images.length < 6 ? `<button class="photo add">${icon('camera')}Add photo</button>` : '');
    }
    function drawCat() {
      $$('.cat [data-v]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === p.category));
      $$('.cond [data-v]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === p.condition));
      const c = catalog[p.category];
      $('.sub', el).innerHTML = c.subcategories.map((s) => `<button type="button" class="pill${p.subcategory === s ? ' on' : ''}" data-v="${esc(s)}">${esc(s)}</button>`).join('');
      $('.sizes-field', el).style.display = c.sizes.length ? '' : 'none';
      $('.sizes', el).innerHTML = c.sizes.map((s) => `<button type="button" class="pill${sizes.has(s) ? ' on' : ''}" data-v="${s}">${s}</button>`).join('');
    }

    $('.photos', el).addEventListener('click', async (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) { images.splice(Number(rm.dataset.rm), 1); drawPhotos(); return; }
      if (!e.target.closest('.add')) return;
      const files = (await pickFiles(true)).slice(0, 6 - images.length);
      const jobs = files.map((file) => {
        const item = { loading: true, preview: URL.createObjectURL(file) };
        images.push(item);
        return uploadImage(file).then((url) => { item.url = url; }).catch((err) => {
          images.splice(images.indexOf(item), 1);
          toast(err.message, true);
        }).finally(() => { item.loading = false; URL.revokeObjectURL(item.preview); item.preview = null; drawPhotos(); });
      });
      drawPhotos();
      await Promise.all(jobs);
    });
    $('.cat', el)?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b || b.dataset.v === p.category) return;
      haptic();
      p.category = b.dataset.v;
      p.subcategory = '';
      sizes.clear();
      drawCat();
    });
    $('.cond', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (b) { haptic(); p.condition = b.dataset.v; drawCat(); }
    });
    $('.sub', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (b) { haptic(); p.subcategory = b.dataset.v; drawCat(); }
    });
    $('.sizes', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      haptic();
      sizes.has(b.dataset.v) ? sizes.delete(b.dataset.v) : sizes.add(b.dataset.v);
      b.classList.toggle('on');
    });
    drawPhotos();
    drawCat();

    const bar = attachBar(el, `<button class="btn">${id ? 'Save changes' : 'Publish item'}</button>`, 'sticky-submit');
    const submit = $('button', bar);
    submit.addEventListener('click', async () => {
      if (images.some((im) => im.loading)) return toast('Please wait, photos are still uploading.', false, 'clock');
      const val = (n) => $(`[name="${n}"]`, el).value;
      const body = {
        title: val('title').trim(), price: amount(), brand: val('brand'), description: val('description'),
        category: p.category, subcategory: p.subcategory, condition: p.condition,
        sizes: [...sizes], images: images.map((im) => im.url).filter(Boolean),
      };
      if (!body.images.length) return flagField($('.f-photos', el), 'Please add at least one photo.');
      if (!body.subcategory) return flagField($('.f-sub', el), 'Please choose a type.');
      if (body.title.length < 3) return flagField($('.f-title', el), 'Please enter a title for your item.');
      if (!body.price) return flagField($('.f-price', el), 'Please enter the price.');
      busy(submit);
      try {
        const r = await api(id ? `/me/products/${id}` : '/me/products', { method: id ? 'PUT' : 'POST', body });
        cache.clear();
        if (id) { hapticOk(); toast('Changes saved'); back(); return; }
        const live = state.meta.shop.status === 'active';
        afterNav = () => doneSheet({
          title: live ? 'Your item is live' : 'Item saved',
          text: live ? `Shoppers can now find <b class="wrap">${esc(body.title)}</b> on Waga.` : 'Shoppers will see it as soon as Waga approves your shop.',
          main: { label: 'See my item', href: `#/p/${r.id}` },
          other: { label: 'Add another item', href: '#/sell' },
        });
        back();
      } catch (err) {
        toast(err.message, true);
        busy(submit, false);
      }
    });
  }

  // ── Boot ───────────────────────────────────────────────────
  async function boot() {
    const noPage = () => !location.hash.startsWith('#/') || location.hash === '#/';
    const freshMeta = api('/meta');
    // Opening on the home page: fetch its items now instead of after the account check
    if (noPage() && !new URLSearchParams(location.search).get('p') && !(tg?.initDataUnsafe?.start_param)) {
      for (const path of [`/products?${new URLSearchParams({ offset: 0, limit: 20 })}`, POPULAR_PATH]) {
        const req = api(path);
        req.catch(() => {});
        early.set(path, req);
      }
    }
    const savedMeta = saved.get('meta');
    if (savedMeta && savedMeta.user) {
      state.meta = savedMeta;
      progress(0.7, 0.95);
      freshMeta.then((m) => { state.meta = m; saved.set('meta', m); }).catch(() => {});
    } else {
      try {
        state.meta = await freshMeta;
        progress(0.7, 0.95);
        if (state.meta.user) saved.set('meta', state.meta);
      } catch (err) {
        view.innerHTML = `<div>${topbar('Waga')}${page(emptyState('info', 'Cannot reach Waga', esc(err.message), '<button class="btn" onclick="location.reload()">Try again</button>'))}</div>`;
        hideSplash();
        return;
      }
    }
    if (!state.meta.user) {
      const open = state.meta.appLink ? `<a class="btn" href="${esc(state.meta.appLink)}">${icon('send')}Open Waga</a>` : '';
      view.innerHTML = `<div>${topbar('Waga')}${page(emptyState('logo', 'Open Waga in Telegram',
        'Waga runs inside Telegram. Open our bot and tap “Open Waga”.', open))}</div>`;
      hideSplash();
      return;
    }
    // Deep links: t.me/<bot>/<app>?startapp=p_12 (item) or s_3 (shop)
    const start = tg?.initDataUnsafe?.start_param || '';
    const openItem = new URLSearchParams(location.search).get('p');
    // Telegram puts its own data after "#", so only "#/..." counts as a page (noPage above)
    if (noPage() && /^\d+$/.test(openItem || '')) history.replaceState(null, '', `#/p/${openItem}`);
    if (noPage()) {
      if (/^p_\d+$/.test(start)) history.replaceState(null, '', `#/p/${start.slice(2)}`);
      if (/^s_\d+$/.test(start)) history.replaceState(null, '', `#/shop/${start.slice(2)}`);
    }
    window.addEventListener('hashchange', router);
    router();
  }
  boot();
})();
