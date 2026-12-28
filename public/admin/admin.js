/* Waga admin console */
(() => {
  'use strict';
  const root = document.getElementById('root');
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = (n) => `ETB ${Number(n).toLocaleString('en-US')}`;
  const date = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const ICONS = {
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.2-4.2"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  };
  const icon = (n) => `<svg class="i" viewBox="0 0 24 24">${ICONS[n]}</svg>`;
  const avatar = (s, cls = '') => `<div class="avatar ${cls}">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : esc((s.name || '?')[0].toUpperCase())}</div>`;
  const STATUS = { active: 'Active', pending: 'Pending', disabled: 'Deactivated', sold: 'Sold', hidden: 'Hidden' };
  // Logos are shown small, so shrink them before upload (a phone photo can be 5 MB)
  async function shrinkImage(file, max) {
    const src = await createImageBitmap(file).catch(() => null);
    if (!src) return file;
    const k = Math.min(1, max / Math.max(src.width, src.height));
    const c = document.createElement('canvas');
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.85));
  }
  // Item photos: a large copy for the item page and a small one for lists
  async function uploadItemPhoto(file) {
    const fd = new FormData();
    fd.append('image', await shrinkImage(file, 1400), 'photo.jpg');
    fd.append('thumb', await shrinkImage(file, 560), 'thumb.jpg');
    const res = await fetch('/api/admin/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    return data.url;
  }

  // Small copy of uploaded photos for lists; older photos fall back to the full one
  const thumbUrl = (u) => (/^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(u) ? u.replace(/\.(\w+)$/, '-t.$1') : u);
  const thumbImg = (u) => `<img src="${esc(thumbUrl(u))}" data-full="${esc(u)}" loading="lazy" decoding="async" alt="">`;
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.dataset.full && !img.dataset.fellBack) { img.dataset.fellBack = '1'; img.src = img.dataset.full; }
  }, true);
  const pill = (s) => `<span class="status ${s}">${STATUS[s]}</span>`;

  const tokenStore = {
    get: () => { try { return localStorage.getItem('waga_admin'); } catch { return null; } },
    set: (t) => { try { t ? localStorage.setItem('waga_admin', t) : localStorage.removeItem('waga_admin'); } catch { /* ignore */ } },
  };
  let token = tokenStore.get();

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(`/api/admin${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== '/login') { token = null; tokenStore.set(null); loginView(); throw new Error(data.error); }
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
  }

  function toast(msg, err = false) {
    $('.toast')?.remove();
    const el = document.createElement('div');
    el.className = `toast${err ? ' err' : ''}`;
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // ── Login ──────────────────────────────────────────────────
  function loginView() {
    root.innerHTML = `
      <div class="login"><form>
        <img src="/assets/logo-192.webp" alt="Waga">
        <h1>Waga Admin</h1><p>Sign in to manage shops and items</p>
        <input class="input" type="password" name="password" placeholder="Admin password" autocomplete="current-password" autofocus>
        <button class="btn block">Sign in</button>
        <div class="err"></div>
      </form></div>`;
    const form = $('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button', form);
      btn.disabled = true;
      try {
        token = (await api('/login', { method: 'POST', body: { password: form.password.value } })).token;
        tokenStore.set(token);
        dashboard();
      } catch (err) {
        $('.err', form).textContent = err.message;
        btn.disabled = false;
      }
    });
  }

  // ── Dashboard ──────────────────────────────────────────────
  const ui = { tab: 'shops', shopStatus: '', itemStatus: '', offerStatus: '', itemSort: '', q: '' };
  const STATUS_OF = { shops: 'shopStatus', items: 'itemStatus', offers: 'offerStatus' }; // each tab keeps its own filter

  function dashboard() {
    root.innerHTML = `
      <div class="wrap">
        <header class="top">
          <img src="/assets/logo-192.webp" alt="">
          <div class="t"><b>Waga Admin</b><small>Shops &amp; items</small></div>
          <button class="btn light sm samples-add" hidden></button>
          <button class="btn light sm samples-btn" hidden></button>
          <button class="btn sm add-shop">${icon('plus')}Add shop</button>
          <button class="btn light sm logout">${icon('out')}Sign out</button>
        </header>
        <div class="stats"></div>
        <div class="insights"></div>
        <div class="toolbar">
          <div class="tabs"><button data-tab="shops">Shops</button><button data-tab="items">Items</button><button data-tab="offers">Offers</button></div>
          <div class="chips"></div>
          <label class="search">${icon('search')}<input></label>
        </div>
        <div class="channel"></div>
        <div class="table"></div>
      </div>`;

    $('.add-shop').addEventListener('click', () => shopForm(null));
    $('.samples-btn').addEventListener('click', () => toggleSamples(true));
    $('.samples-add').addEventListener('click', () => toggleSamples(false));
    $('.logout').addEventListener('click', () => { token = null; tokenStore.set(null); loginView(); });
    $('.tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) { ui.tab = b.dataset.tab; drawToolbar(); loadTable(); }
    });
    $('.chips').addEventListener('click', (e) => {
      if (e.target.closest('[data-sort]')) { ui.itemSort = ui.itemSort ? '' : 'views'; drawToolbar(); loadTable(); return; }
      const b = e.target.closest('[data-st]');
      if (!b) return;
      ui[STATUS_OF[ui.tab]] = b.dataset.st;
      drawToolbar();
      loadTable();
    });
    let t;
    $('.search input').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { ui.q = e.target.value.trim(); loadTable(); }, 250);
    });
    $('.stats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (!b) return;
      const [tab, st] = b.dataset.go.split(':');
      ui.tab = tab;
      ui[STATUS_OF[tab]] = st;
      drawToolbar();
      loadTable();
    });
    $('.insights').addEventListener('click', (e) => {
      if (e.target.closest('.see-views')) {
        ui.tab = 'items'; ui.itemStatus = ''; ui.itemSort = 'views';
        drawToolbar(); loadTable();
        $('.toolbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const row = e.target.closest('[data-shop]');
      if (row) openShop(Number(row.dataset.shop));
    });
    drawToolbar();
    loadStats();
    loadInsights();
    loadTable();
    api('/meta').then((m) => { ui.cities = m.cities; ui.reasons = m.reasons; }).catch(() => {});
  }

  // Sample listings: example iPhones with typical prices, added or removed in one go
  let sampleCount = 0;
  async function toggleSamples(removing) {
    const btn = $(removing ? '.samples-btn' : '.samples-add');
    if (removing && !confirm(`Remove all ${sampleCount} sample items? Real shops are not affected.`)) return;
    btn.disabled = true;
    btn.textContent = removing ? 'Removing…' : 'Adding…';
    try {
      const r = await api('/samples', { method: removing ? 'DELETE' : 'POST' });
      toast(removing ? `Removed ${r.removed} sample items` : r.already ? 'Samples are already there' : `Added ${r.added} sample items`);
      loadStats();
      loadTable();
    } catch (err) {
      toast(err.message, true);
    }
    btn.disabled = false;
  }

  async function loadStats() {
    const s = await api('/stats');
    sampleCount = s.samples || 0;
    const sb = $('.samples-btn');
    sb.hidden = !sampleCount;
    sb.textContent = `Remove samples (${sampleCount})`;
    const sa = $('.samples-add');
    sa.hidden = !s.samplesMissing;
    sa.textContent = `Add samples (${s.samplesMissing})`;
    $('.stats').innerHTML = [
      ['shops:unlinked', 'Not linked yet', s.unlinked, 'var(--yellow)'],
      ['shops:active', 'Active shops', s.active, 'var(--green)'],
      ['shops:disabled', 'Deactivated shops', s.disabled, 'var(--red)'],
      ['items:active', 'Live items', s.products, 'var(--ink)'],
      ['offers:open', 'Open offers', s.offers, 'var(--green)'],
      ['offers:complaints', 'Complaints', s.complaints, s.complaints ? 'var(--red)' : 'var(--muted)'],
      [null, 'Telegram users', s.users, 'var(--muted)'],
    ].map(([go, label, n, c]) => `<${go ? `button data-go="${go}"` : 'div'} class="stat" style="--c:${c}">
      <small>${label}</small><b>${n}</b></${go ? 'button' : 'div'}>`).join('');
  }

  // ── Insights: people opening the app + most viewed items ───
  const num = (n) => Number(n).toLocaleString('en-US');
  async function loadInsights() {
    let d;
    try { d = await api('/insights'); } catch { return; }
    const o = d.opens;
    const max = Math.max(1, ...d.daily.map((x) => x.people));
    const lastDay = d.daily.length - 1;
    const dayName = (iso, i) => (i === lastDay ? 'Today'
      : new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }));
    $('.insights').innerHTML = `
      <section class="panel">
        <div class="panel-head"><h3>People who opened Waga</h3><small>Ethiopia time</small></div>
        <div class="nums">
          <div><b>${num(o.today_people)}</b><small>Today</small></div>
          <div><b>${num(o.week_people)}</b><small>Last 7 days</small></div>
          <div><b>${num(o.month_people)}</b><small>Last 30 days</small></div>
          <div><b>${num(o.all_people)}</b><small>All time</small></div>
        </div>
        <div class="bars" role="img" aria-label="People who opened Waga each day, last 14 days">
          ${d.daily.map((x, i) => `
            <div class="bar${i === lastDay ? ' today' : ''}" tabindex="0"
              data-tip="${esc(dayName(x.day, i))}: ${num(x.people)} ${x.people === 1 ? 'person' : 'people'} · opened ${num(x.opens)}×">
              <i style="height:${x.people ? Math.max(4, Math.round((x.people / max) * 100)) : 0}%"></i>
              <span>${i === lastDay ? 'Today' : Number(x.day.slice(8))}</span>
            </div>`).join('')}
        </div>
        <small class="note">Each person counts once a day. Today Waga was opened ${num(o.today_opens)} ${o.today_opens === 1 ? 'time' : 'times'} in total. Counting of every open started on 4 Dec 2026; days before that only include each person's first and last visit.</small>
      </section>
      <section class="panel">
        <div class="panel-head"><h3>Most viewed items</h3><button class="link see-views">See all</button></div>
        ${d.top.length ? d.top.map((p, i) => `
          <div class="rank" data-shop="${p.shop_id}">
            <span class="n">${i + 1}</span>
            <div class="thumb">${p.images[0] ? thumbImg(p.images[0]) : ''}</div>
            <div class="info"><b>${esc(p.title)}</b><small>${esc(p.shop_name)} · ${money(p.price)}${p.status !== 'active' ? ` · ${STATUS[p.status]}` : ''}</small></div>
            <div class="views"><b>${num(p.views)}</b><small>views</small></div>
          </div>`).join('') : '<div class="empty sm">No item has been viewed yet.</div>'}
        <small class="note">${num(o.item_views)} item views in total. A view is counted each time a buyer opens an item page (the seller's own visits don't count).</small>
      </section>
      <section class="panel wide">
        <div class="panel-head"><h3>People from ads</h3><small>Last 30 days</small></div>
        ${d.ads.length ? d.ads.map((a) => `
          <div class="rank still">
            <div class="info"><b>${a.source ? esc(a.source.replace(/^ad/, 'AD-')) : a.product_id ? 'Item link' : 'Bot opened without an ad link'}</b><small>${a.product_id ? esc(a.title || 'Deleted item') : 'General welcome message'}</small></div>
            <div class="views"><b>${num(a.people)}</b><small>pressed Start</small></div>
            <div class="views"><b>${num(a.opened)}</b><small>opened Waga</small></div>
          </div>`).join('') : '<div class="empty sm">Nobody yet.</div>'}
        <small class="note">Ad link: t.me/your-bot?start=p_ITEM_adNUMBER, for example start=p_120_ad103.</small>
      </section>`;
  }

  function drawToolbar() {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
    const opts = {
      shops: [['', 'All'], ['active', 'Active'], ['disabled', 'Deactivated'], ['unlinked', 'Not linked yet']],
      items: [['', 'All'], ['active', 'Live'], ['sold', 'Sold'], ['hidden', 'Hidden']],
      offers: [['', 'All'], ['complaints', 'Complaints'], ['open', 'Open'], ['closed', 'Ended']],
    }[ui.tab];
    const cur = ui[STATUS_OF[ui.tab]];
    $('.search input').placeholder = ui.tab === 'offers' ? 'Search shopper name or phone, seller, item…' : 'Search name, phone, @username, city, code…';
    if (ui.tab === 'offers') loadChannel(); else $('.channel').innerHTML = '';
    $('.chips').innerHTML = opts.map(([k, l]) => `<button class="chip${cur === k ? ' on' : ''}" data-st="${k}">${l}</button>`).join('')
      + (ui.tab === 'items' ? `<button class="chip sort${ui.itemSort ? ' on' : ''}" data-sort>Most viewed first</button>` : '');
  }

  async function loadTable() {
    const table = $('.table');
    const qs = new URLSearchParams({ q: ui.q, status: ui[STATUS_OF[ui.tab]] });
    if (ui.tab === 'items' && ui.itemSort) qs.set('sort', ui.itemSort);
    const req = (table._req = {});
    try {
      if (ui.tab === 'shops') {
        const shops = await api(`/shops?${qs}`);
        if (table._req !== req) return;
        drawShops(shops);
      } else if (ui.tab === 'offers') {
        const offers = await api(`/offers?${qs}`);
        if (table._req !== req) return;
        drawOffers(offers);
      } else {
        const items = await api(`/products?${qs}`);
        if (table._req !== req) return;
        drawItems(items);
      }
    } catch (err) {
      toast(err.message, true);
    }
  }

  function drawShops(shops) {
    const table = $('.table');
    table.className = 'table';
    if (!shops.length) { table.innerHTML = '<div class="empty"><b>No shops here</b>Try another filter or search.</div>'; return; }
    table.innerHTML = `
      <div class="tr head"><span>Shop</span><span class="hide-sm">Owner</span><span class="hide-sm">City</span><span class="hide-sm">Items</span><span class="hide-sm">Joined</span><span style="text-align:right">Active</span></div>
      ${shops.map((s) => `
        <div class="tr body" data-id="${s.id}">
          <div class="who">${avatar(s)}<div><b>${esc(s.name)}</b><small>${s.telegram ? `@${esc(s.telegram)}` : esc(s.phone)}</small></div></div>
          <div class="cell hide-sm">${s.is_sample ? '<span class="status sold">Sample shop</span><div class="sub">Example listings</div>'
            : s.owner_id ? `${esc(s.owner_name || '—')}<div class="sub">${esc(s.phone)}</div>`
            : `<span class="status pending">Not linked</span><div class="sub">Code ${esc(s.claim_code)}</div>`}</div>
          <div class="cell hide-sm">${esc(s.city)}</div>
          <div class="cell hide-sm">${s.listings}</div>
          <div class="cell hide-sm">${date(s.created_at)}</div>
          <div class="end">${pill(s.status)}<button class="switch${s.status === 'active' ? ' on' : ''}" data-switch="${s.id}" aria-label="Activate or deactivate ${esc(s.name)}"></button></div>
        </div>`).join('')}`;

    table.onclick = (e) => {
      const sw = e.target.closest('[data-switch]');
      const row = e.target.closest('.tr.body');
      if (sw) { e.stopPropagation(); const s = shops.find((x) => x.id === Number(sw.dataset.switch)); setShopStatus(s, s.status !== 'active'); return; }
      if (row) openShop(Number(row.dataset.id));
    };
  }

  async function setShopStatus(shop, activate) {
    if (!activate && !confirm(`Deactivate “${shop.name}”?\n\nTheir items will be hidden from buyers until you activate the shop again.`)) return;
    try {
      await api(`/shops/${shop.id}`, { method: 'PATCH', body: { status: activate ? 'active' : 'disabled' } });
      toast(activate ? `${shop.name} is now active` : `${shop.name} was deactivated`);
      loadStats();
      loadTable();
      if ($('.drawer')) openShop(shop.id);
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function setItemStatus(id, visible) {
    try {
      await api(`/products/${id}`, { method: 'PATCH', body: { status: visible ? 'active' : 'hidden' } });
      toast(visible ? 'Item is visible again' : 'Item hidden from buyers');
      loadStats();
      loadTable();
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function deleteItem(id, title) {
    if (!confirm(`Delete “${title}” permanently? This cannot be undone.`)) return false;
    try {
      await api(`/products/${id}`, { method: 'DELETE' });
      toast('Item deleted');
      loadStats();
      loadTable();
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    }
  }

  function drawItems(items) {
    const table = $('.table');
    table.className = 'table items';
    if (!items.length) { table.innerHTML = '<div class="empty"><b>No items here</b>Try another filter or search.</div>'; return; }
    table.innerHTML = `
      <div class="tr head"><span>Item</span><span class="hide-sm">Shop</span><span class="hide-sm">Price</span><span class="hide-sm">Views</span><span class="hide-sm">Posted</span><span style="text-align:right">Visible</span></div>
      ${items.map((p) => `
        <div class="tr body" data-shop="${p.shop_id}">
          <div class="who"><div class="thumb">${p.images[0] ? thumbImg(p.images[0]) : ''}</div>
            <div><b>${esc(p.title)}</b><small>${esc(p.subcategory)} · ${money(p.price)}</small></div></div>
          <div class="cell hide-sm">${esc(p.shop_name)}${p.shop_status !== 'active' ? `<div class="sub">Shop ${STATUS[p.shop_status].toLowerCase()}</div>` : ''}</div>
          <div class="cell hide-sm">${money(p.price)}</div>
          <div class="cell hide-sm">${p.views}</div>
          <div class="cell hide-sm">${date(p.created_at)}</div>
          <div class="end">${p.status === 'sold' ? pill('sold') : `<button class="switch${p.status === 'active' ? ' on' : ''}" data-item="${p.id}" aria-label="Show or hide item"></button>`}
            <button class="btn light sm" data-photos="${p.id}" aria-label="Edit item">${icon('edit')}Edit</button>
            <button class="btn danger sm" data-del="${p.id}" aria-label="Delete item">${icon('trash')}</button></div>
        </div>`).join('')}`;

    table.onclick = async (e) => {
      const sw = e.target.closest('[data-item]');
      const del = e.target.closest('[data-del]');
      if (sw) { e.stopPropagation(); const p = items.find((x) => x.id === Number(sw.dataset.item)); setItemStatus(p.id, p.status !== 'active'); return; }
      if (del) { e.stopPropagation(); const p = items.find((x) => x.id === Number(del.dataset.del)); deleteItem(p.id, p.title); return; }
      const ph = e.target.closest('[data-photos]');
      if (ph) { e.stopPropagation(); itemPhotos(items.find((x) => x.id === Number(ph.dataset.photos))); return; }
      const row = e.target.closest('.tr.body');
      if (row) openShop(Number(row.dataset.shop));
    };
  }

  // ── Shop drawer ────────────────────────────────────────────
  async function openShop(id) {
    let data;
    try { data = await api(`/shops/${id}`); } catch (err) { toast(err.message, true); return; }
    const { shop: s, products, offerStats } = data;
    const { d, close } = openDrawer(`
      <div class="card">
        <div class="hd">${avatar(s, 'lg')}<div style="flex:1;min-width:0"><h2>${esc(s.name)}</h2>${pill(s.status)}</div>
          <button class="btn light sm edit">Edit</button></div>
      </div>
      <div class="card toggle-row">
        <div><b>${s.status === 'active' ? 'Shop is active' : 'Shop is deactivated'}</b>
          <small>${s.status === 'active' ? 'Buyers can see and contact this shop.' : 'Hidden from buyers. Turn on to make it live.'}</small></div>
        <button class="switch${s.status === 'active' ? ' on' : ''}" data-switch aria-label="Activate or deactivate"></button>
      </div>
      ${s.is_sample ? `
      <div class="card code-card">
        <b>Sample shop</b>
        <small>Example items (iPhone, Samsung, headphones & earbuds) with typical Addis Ababa prices. Their item pages show "Typical price" and a "Sell on Waga" button instead of contact details. Use Edit on each item to change its price or add real pictures. Remove them all with the "Remove samples" button at the top.</small>
      </div>` : s.owner_id ? `
      <div class="card toggle-row">
        <div><b>Linked to ${esc(s.owner_name || 'owner')}${s.owner_username ? ` (@${esc(s.owner_username)})` : ''}</b>
          <small>This Telegram account manages the shop's items. Telegram ID ${s.owner_id}.</small></div>
        <button class="btn light sm unlink">Unlink</button>
      </div>` : `
      <div class="card code-card">
        <b>Not linked yet</b>
        <small>${s.telegram ? `It links by itself when <b>@${esc(s.telegram)}</b> opens Waga. ` : ''}Or the owner opens Waga → My shop and enters this code:</small>
        <div class="code"><span>${esc(s.claim_code)}</span><button class="btn light sm copy">${icon('copy')}Copy</button></div>
      </div>`}
      ${s.is_sample ? '' : `<div class="card toggle-row">
        <div><b>${s.offers_blocked ? 'Blocked from offers' : 'Can open shoppers’ numbers'}</b>
          <small>Opened ${offerStats.numbers} ${offerStats.numbers === 1 ? 'number' : 'numbers'} · ${offerStats.complaints} ${offerStats.complaints === 1 ? 'complaint' : 'complaints'}</small></div>
        <button class="switch${s.offers_blocked ? '' : ' on'}" data-offers aria-label="Let this shop open shoppers' numbers"></button>
      </div>`}
      <div class="card"><dl>
        <dt>Phone</dt><dd><a href="tel:${esc(s.phone)}">${esc(s.phone)}</a></dd>
        <dt>Shop Telegram</dt><dd>${s.telegram ? `<a href="https://t.me/${esc(s.telegram)}" target="_blank" rel="noopener" style="color:var(--green);font-weight:600">@${esc(s.telegram)}</a>` : '—'}</dd>
        <dt>City</dt><dd>${esc(s.city)}</dd>
        <dt>Joined</dt><dd>${date(s.created_at)}</dd>
        ${s.description ? `<dt>About</dt><dd>${esc(s.description)}</dd>` : ''}
      </dl></div>
      <h3>Items (${products.length})</h3>
      ${products.length ? products.map((p) => `
        <div class="mini" data-pid="${p.id}">
          <div class="thumb">${p.images[0] ? thumbImg(p.images[0]) : ''}</div>
          <div class="info"><b>${esc(p.title)}</b><small>${money(p.price)} · ${p.views} views</small></div>
          ${p.status === 'sold' ? pill('sold') : `<button class="switch${p.status === 'active' ? ' on' : ''}" data-item="${p.id}" aria-label="Show or hide"></button>`}
          <button class="btn light sm" data-photos="${p.id}" aria-label="Edit item">${icon('edit')}</button>
          <button class="btn danger sm" data-del="${p.id}" aria-label="Delete">${icon('trash')}</button>
        </div>`).join('') : '<div class="empty" style="padding:24px">No items yet. The owner adds items from Waga in Telegram.</div>'}`);

    $('[data-switch]', d).addEventListener('click', () => setShopStatus(s, s.status !== 'active'));
    $('[data-offers]', d)?.addEventListener('click', async () => { if (await blockShop(s.id, s.name, !s.offers_blocked)) openShop(s.id); });
    $('.edit', d).addEventListener('click', () => shopForm(s));
    $('.copy', d)?.addEventListener('click', () => {
      navigator.clipboard.writeText(s.claim_code).then(() => toast('Code copied'), () => toast(s.claim_code));
    });
    $('.unlink', d)?.addEventListener('click', async () => {
      if (!confirm(`Unlink this Telegram account from “${s.name}”?\n\nThey will no longer manage the shop. The shop gets a new code.`)) return;
      try {
        await api(`/shops/${s.id}/unlink`, { method: 'POST' });
        toast('Unlinked');
        loadStats();
        loadTable();
        openShop(s.id);
      } catch (err) { toast(err.message, true); }
    });
    d.addEventListener('click', async (e) => {
      const sw = e.target.closest('[data-item]');
      const del = e.target.closest('[data-del]');
      if (sw) {
        const p = products.find((x) => x.id === Number(sw.dataset.item));
        await setItemStatus(p.id, p.status !== 'active');
        openShop(id);
      }
      if (del) {
        const p = products.find((x) => x.id === Number(del.dataset.del));
        if (await deleteItem(p.id, p.title)) openShop(id);
      }
      const ph = e.target.closest('[data-photos]');
      if (ph) itemPhotos(products.find((x) => x.id === Number(ph.dataset.photos)), () => openShop(id));
    });
  }

  // ── Offers and complaints ──────────────────────────────────
  const ETH = { timeZone: 'Africa/Addis_Ababa' };
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { ...ETH, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  const lastDay = (iso) => new Date(Date.parse(iso) - 1000).toLocaleDateString('en-GB', { ...ETH, weekday: 'short', day: 'numeric', month: 'short' });
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const offerPill = (o) => (o.status === 'open' ? '<span class="status active">Open</span>'
    : `<span class="status sold">${{ shopper: 'Cancelled by shopper', admin: 'Closed by Waga' }[o.closed_reason] || 'Ended'}</span>`);
  const copy = (value) => navigator.clipboard.writeText(value).then(() => toast('Copied'), () => toast(value));
  // Runs an action for a button: shows errors, and reports whether it worked
  async function act(btn, fn) {
    if (btn) btn.disabled = true;
    try { await fn(); return true; } catch (err) { toast(err.message, true); if (btn) btn.disabled = false; return false; }
  }
  const blockShop = async (id, name, blocked) => {
    if (blocked && !confirm(`Block “${name}” from offers?\n\nThey can no longer open shoppers' phone numbers. Their shop and items stay on Waga.`)) return false;
    return act(null, async () => {
      await api(`/shops/${id}/offers`, { method: 'PATCH', body: { blocked } });
      toast(blocked ? `${name} can't open numbers any more` : `${name} can open numbers again`);
    });
  };

  // Connecting the private sellers channel
  async function loadChannel() {
    const box = $('.channel');
    let c;
    try { c = await api('/channel'); } catch { return; }
    if (ui.tab !== 'offers') return;
    if (c.channel) {
      const problem = c.error ? `Telegram said: ${c.error}` : c.missing.length ? `Turn on these admin rights for the bot: ${c.missing.join(', ')}` : '';
      box.innerHTML = `<div class="panel channel-on${problem ? ' bad' : ''}"><div><b>Sellers channel: ${esc(c.channel.title)}</b>
        <small>${problem ? esc(problem) : 'Connected. Only active Waga shops can join, from My shop in the app.'}</small></div>
        <button class="btn light sm copy-link">${icon('copy')}Copy join link</button><button class="btn light sm disconnect">Disconnect</button></div>`;
      $('.copy-link', box).onclick = () => copy(c.channel.link);
      $('.disconnect', box).onclick = async () => {
        if (!confirm('Disconnect the sellers channel?\n\nShoppers can\'t send offers until a channel is connected again.')) return;
        if (await act(null, () => api('/channel', { method: 'DELETE' }))) loadChannel();
      };
      return;
    }
    box.innerHTML = `<div class="panel channel-off"><b>Connect your sellers channel</b>
      <small>Shoppers see “Make an offer” once a channel is connected.</small>
      <ol><li>In Telegram, create a <b>private channel</b> for your sellers.</li>
        <li>Open it → Administrators → add <b>${c.bot ? `@${esc(c.bot)}` : 'your Waga bot'}</b>. Let it post messages, delete messages and add subscribers.</li>
        <li>Come back here and tap Connect. If your channel isn't listed, post any message in it and tap Refresh.</li></ol>
      ${c.choices.map((x) => `<div class="mini"><div class="info"><b>${esc(x.title)}</b><small>${x.added_by ? `Bot added by ${esc(x.added_by)}` : 'The bot is an admin here'}</small></div>
        <button class="btn sm" data-connect="${x.id}">Connect</button></div>`).join('')}
      <button class="btn light sm refresh">Refresh</button></div>`;
    $('.refresh', box).onclick = loadChannel;
    box.querySelectorAll('[data-connect]').forEach((b) => {
      b.onclick = async () => {
        if (await act(b, () => api('/channel', { method: 'POST', body: { id: Number(b.dataset.connect) } }))) { toast('Channel connected'); loadChannel(); }
      };
    });
  }

  function drawOffers(offers) {
    const table = $('.table');
    table.className = 'table offers';
    if (!offers.length) {
      table.innerHTML = ui.offerStatus === 'complaints' && !ui.q ? '<div class="empty"><b>No complaints to solve</b>New ones show here.</div>'
        : '<div class="empty"><b>No offers here</b>Try another filter or search.</div>';
      return;
    }
    table.innerHTML = `
      <div class="tr head"><span>Item</span><span class="hide-sm">Shopper</span><span class="hide-sm">Until</span><span class="hide-sm">Have the number</span><span style="text-align:right">Status</span></div>
      ${offers.map((o) => `
        <div class="tr body" data-id="${o.id}">
          <div class="who"><div class="thumb">${o.image ? thumbImg(o.image) : ''}</div>
            <div><b>${esc(o.title)}</b><small>Offers ${money(o.price)}<span class="show-sm"> · ${esc(o.name)}</span></small></div></div>
          <div class="cell hide-sm">${esc(o.name)}<div class="sub">${esc(o.phone)}</div></div>
          <div class="cell hide-sm">${lastDay(o.deadline)}</div>
          <div class="cell hide-sm">${plural(o.sellers, 'seller', 'sellers')}</div>
          <div class="end">${o.open_complaints ? `<span class="status disabled">${plural(o.open_complaints, 'complaint', 'complaints')}</span>` : offerPill(o)}</div>
        </div>`).join('')}`;
    table.onclick = (e) => {
      const row = e.target.closest('.tr.body');
      if (row) openOffer(Number(row.dataset.id));
    };
  }

  // Everything about one offer: the complaint first, then who the shopper is and which sellers had the number
  // drafts: notes typed but not saved yet, kept while the page is drawn again
  async function openOffer(id, drafts = {}) {
    let data;
    try { data = await api(`/offers/${id}`); } catch (err) { toast(err.message, true); return; }
    const { offer: o, sellers, complaints, shopper } = data;
    const seller = (shopId) => sellers.find((v) => v.shop_id === shopId);
    const reload = () => {
      loadStats();
      loadTable();
      openOffer(id, Object.fromEntries([...d.querySelectorAll('[data-cid]')].map((x) => [x.dataset.cid, $('textarea', x)?.value])));
    };
    const tel = (phone) => `tel:${esc(String(phone).replace(/\s/g, ''))}`;

    const { d } = openDrawer(`
      <div class="card">
        <div class="hd"><div class="thumb">${o.image ? thumbImg(o.image) : ''}</div>
          <div style="flex:1;min-width:0"><h2>${esc(o.title)}</h2>${offerPill(o)}</div></div>
        <dl style="margin-top:14px">
          <dt>Offer</dt><dd><b>${money(o.price)}</b> (price on Waga: ${money(o.list_price)})</dd>
          <dt>Wants</dt><dd>${o.condition === 'new' ? 'Brand new' : 'Used'}</dd>
          <dt>Sent</dt><dd>${when(o.created_at)}</dd>
          <dt>Until</dt><dd>end of ${lastDay(o.deadline)}</dd>
        </dl>
        ${o.status === 'open' && !o.message_id ? `<small class="note">Not in the channel yet; Waga keeps trying.${o.post_error ? ` Telegram said: ${esc(o.post_error)}` : ''}</small>` : ''}
        ${o.status === 'open' ? '<button class="btn light block close-offer">Remove this offer from the channel</button>' : ''}
      </div>
      ${complaints.map((c) => {
        const v = seller(c.shop_id);
        const solved = c.status === 'resolved';
        return `<div class="card complaint${solved ? ' solved' : ''}" data-cid="${c.id}">
          <b>${solved ? 'Solved complaint' : 'Complaint'} about ${esc(c.shop_name)}</b>
          <small>${esc(ui.reasons?.[c.reason] || c.reason)} · ${when(c.created_at)}${c.by_admin ? ' · added by you' : ''}</small>
          ${c.note ? `<p>“${esc(c.note)}”</p>` : ''}
          <small>${v ? `${esc(c.shop_name)} opened the number on ${when(v.first_at)}${v.times > 1 ? `, ${v.times} times in total` : ''}.` : ''}
            ${c.warned_at ? `Warned on ${when(c.warned_at)}.` : ''}</small>
          ${solved ? `${c.admin_note ? `<small>Your note: ${esc(c.admin_note)}</small>` : ''}<button class="btn light sm" data-do="reopen">Open again</button>` : `
          <div class="acts">
            <a class="btn light sm" href="${tel(o.phone)}">Call shopper</a>
            ${v?.phone ? `<a class="btn light sm" href="${tel(v.phone)}">Call seller</a>` : ''}
            <button class="btn light sm" data-do="warn">${c.warned_at ? 'Warn again' : 'Warn seller'}</button>
            ${v?.shop_id ? `<button class="btn danger sm" data-do="block">${v.offers_blocked ? 'Unblock seller' : 'Block seller'}</button>` : ''}
          </div>
          <textarea class="input" maxlength="1000" rows="2" placeholder="What did you do? (only you see this)">${esc(drafts[c.id] || c.admin_note)}</textarea>
          <button class="btn block" data-do="resolve">Mark as solved and tell the shopper</button>`}
        </div>`;
      }).join('')}
      <h3>Shopper</h3>
      <div class="card">
        <div class="person"><div><b>${esc(o.name)}</b>
          <small>${plural(shopper.offers, 'offer', 'offers')} · ${plural(shopper.complaints, 'complaint', 'complaints')} made${o.username ? ` · <a href="https://t.me/${esc(o.username)}" target="_blank" rel="noopener">@${esc(o.username)}</a>` : ''}</small></div>
          <a class="btn light sm" href="${tel(o.phone)}">${esc(o.phone)}</a>
          <button class="btn light sm copy-phone" aria-label="Copy phone number">${icon('copy')}</button></div>
        <div class="toggle-row" style="margin-top:14px"><div><b>${o.shopper_blocked ? 'Blocked from sending offers' : 'Can send offers'}</b></div>
          <button class="switch${o.shopper_blocked ? '' : ' on'} shopper-switch" aria-label="Let this shopper send offers"></button></div>
      </div>
      <h3>Sellers who have the number (${sellers.length})</h3>
      ${sellers.length ? sellers.map((v) => `
        <div class="card seller" data-shop="${v.shop_id || ''}">
          <div class="person"><div><b>${esc(v.shop_name)}</b>
            <small>Opened ${when(v.first_at)}${v.times > 1 ? ` · ${v.times} times` : ''} · ${plural(v.complaints, 'complaint', 'complaints')} in total${v.offers_blocked ? ' · <span class="red">blocked</span>' : ''}</small></div>
            ${v.phone ? `<a class="btn light sm" href="${tel(v.phone)}">${esc(v.phone)}</a>` : ''}</div>
          ${v.shop_id ? `<div class="acts"><button class="btn light sm" data-do="shop">See shop</button>
            <button class="btn light sm" data-do="complain">Add a complaint</button></div>` : ''}
        </div>`).join('') : '<div class="empty sm">No seller has opened this number.</div>'}`);

    $('.copy-phone', d).onclick = () => copy(o.phone);
    if ($('.close-offer', d)) {
      $('.close-offer', d).onclick = async (e) => {
        if (confirm('Remove this offer? Sellers will no longer see it.') && await act(e.target, () => api(`/offers/${o.id}/close`, { method: 'POST' }))) { toast('Offer removed'); reload(); }
      };
    }
    $('.shopper-switch', d).onclick = async (e) => {
      const blocked = !o.shopper_blocked;
      if (blocked && !confirm(`Block ${o.name} from sending offers?\n\nTheir open offers are removed too.`)) return;
      if (await act(e.target, () => api(`/shoppers/${o.user_id}`, { method: 'PATCH', body: { blocked } }))) { toast(blocked ? `${o.name} is blocked` : `${o.name} can send offers again`); reload(); }
    };
    d.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-do]');
      if (!b) return;
      const what = b.dataset.do;
      const c = complaints.find((x) => x.id === Number(b.closest('[data-cid]')?.dataset.cid));
      const v = seller(Number(b.closest('[data-shop]')?.dataset.shop) || c?.shop_id);
      const note = c && $('textarea', b.closest('.complaint'))?.value;
      if (what === 'shop') return openShop(v.shop_id);
      if (what === 'complain') return complaintForm(o, v, reload);
      if (what === 'block') { if (await blockShop(v.shop_id, v.shop_name, !v.offers_blocked)) reload(); return; }
      if (what === 'warn') {
        if (!confirm(`Send ${c.shop_name} a warning from the Waga bot?`)) return;
        if (await act(b, () => api(`/complaints/${c.id}/warn`, { method: 'POST' }))) { toast('Warning sent'); reload(); }
        return;
      }
      const status = what === 'resolve' ? 'resolved' : 'open';
      if (await act(b, () => api(`/complaints/${c.id}`, { method: 'PATCH', body: { status, note } }))) { toast(status === 'resolved' ? 'Complaint solved' : 'Complaint is open again'); reload(); }
    });
  }

  // For shoppers who complain by phone or chat
  async function complaintForm(o, v, done) {
    if (!ui.reasons) ui.reasons = (await api('/meta')).reasons;
    const { d } = openDrawer(`
      <div class="card"><h2 style="margin:0">Complaint about ${esc(v.shop_name)}</h2><small class="note">From ${esc(o.name)} · ${esc(o.title)}</small></div>
      <form class="card form" novalidate>
        <label>What happened?<select class="input" name="reason">${Object.entries(ui.reasons).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
        <label>What the shopper said <i>(optional)</i><textarea class="input" name="note" maxlength="1000"></textarea></label>
        <button class="btn block">Save complaint</button>
      </form>`);
    $('form', d).addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = { ...Object.fromEntries(new FormData(e.target)), shopId: v.shop_id };
      if (await act($('button.block', d), () => api(`/offers/${o.id}/complaints`, { method: 'POST', body }))) { toast('Complaint saved'); done(); }
    });
  }

  // ── Item editor ────────────────────────────────────────────
  // Change an item's title, price, description and photos. The first photo is the cover shown in lists.
  function itemPhotos(item, afterSave) {
    const photos = item.images.map((url) => ({ url }));
    const { d, close } = openDrawer(`
      <div class="card">
        <h2 style="margin:0">Edit item</h2>
        <small class="note">${item.shop_name ? esc(item.shop_name) : ''}</small>
      </div>
      <div class="card form">
        <label>Title<input class="input" name="title" maxlength="80" value="${esc(item.title)}"></label>
        <label>Price (ETB)<div class="prefix birr"><span>ETB</span><input class="input" name="price" inputmode="numeric" value="${item.price}"></div></label>
        <label>Description <i>(optional)</i><textarea class="input" name="description" maxlength="2000" rows="5" placeholder="Storage, battery, colour, what comes in the box">${esc(item.description || '')}</textarea></label>
      </div>
      <div class="card">
        <b style="font-size:14px">Photos</b>
        <div class="photos" style="margin-top:10px"></div>
        <small class="note" style="margin-top:12px">Up to 6 photos. The first one is the cover. Tap a photo to make it the cover.</small>
      </div>
      <button class="btn block save">Save changes</button>`);
    const grid = $('.photos', d);
    const draw = () => {
      grid.innerHTML = photos.map((ph, i) => `
        <div class="photo${ph.loading ? ' loading' : ''}" data-i="${i}">
          <img src="${esc(ph.preview || ph.url)}" alt="">
          ${i === 0 && !ph.loading ? '<span class="cover">Cover</span>' : ''}
          ${ph.loading ? '' : `<button class="x" data-rm="${i}" aria-label="Remove photo">${icon('x')}</button>`}
        </div>`).join('') + (photos.length < 6 ? `<button class="photo add">${icon('camera')}<span>Add photo</span></button>` : '');
    };
    grid.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) { photos.splice(Number(rm.dataset.rm), 1); draw(); return; }
      if (e.target.closest('.add')) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/jpeg,image/png,image/webp';
        input.multiple = true;
        input.onchange = () => {
          [...input.files].slice(0, 6 - photos.length).forEach((file) => {
            const ph = { loading: true, preview: URL.createObjectURL(file) };
            photos.push(ph);
            uploadItemPhoto(file)
              .then((url) => { ph.url = url; })
              .catch((err) => { photos.splice(photos.indexOf(ph), 1); toast(err.message, true); })
              .finally(() => { ph.loading = false; URL.revokeObjectURL(ph.preview); ph.preview = null; draw(); });
          });
          draw();
        };
        input.click();
        return;
      }
      const tile = e.target.closest('.photo[data-i]');
      if (tile && !photos[tile.dataset.i].loading) {
        const [ph] = photos.splice(Number(tile.dataset.i), 1);
        photos.unshift(ph);
        draw();
      }
    });
    $('.save', d).addEventListener('click', async (e) => {
      if (photos.some((ph) => ph.loading)) return toast('Please wait — photos are still uploading.');
      e.target.disabled = true;
      try {
        await api(`/products/${item.id}`, { method: 'PUT', body: {
          title: $('[name=title]', d).value,
          price: $('[name=price]', d).value,
          description: $('[name=description]', d).value,
          images: photos.map((ph) => ph.url),
        } });
        toast('Item saved');
        close();
        loadTable();
        if (afterSave) afterSave();
      } catch (err) {
        toast(err.message, true);
        e.target.disabled = false;
      }
    });
    draw();
  }

  function openDrawer(html) {
    document.querySelectorAll('.scrim, .drawer').forEach((x) => x.remove());
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    const d = document.createElement('aside');
    d.className = 'drawer';
    d.innerHTML = `<button class="close" aria-label="Close">${icon('x')}</button>${html}`;
    const close = () => { scrim.remove(); d.remove(); };
    scrim.addEventListener('click', close);
    $('.close', d).addEventListener('click', close);
    document.addEventListener('keydown', function onKey(e) {
      if (e.key === 'Escape' || !d.isConnected) { close(); document.removeEventListener('keydown', onKey); }
    });
    document.body.append(scrim, d);
    return { d, close };
  }

  // ── Add / edit shop ────────────────────────────────────────
  async function shopForm(shop) {
    if (!ui.cities) ui.cities = (await api('/meta')).cities;
    const s = shop || { name: '', city: '', phone: '', telegram: '', description: '', logo: null };
    let logo = s.logo;
    const { d } = openDrawer(`
      <div class="card">
        <h2 style="margin:0">${shop ? 'Edit shop' : 'Add a shop'}</h2>
        ${shop ? '' : '<small class="note">The shop goes live right away. Its owner then adds items from Waga in Telegram.</small>'}
      </div>
      <form class="card form" novalidate>
        <div class="logo-pick">
          <button type="button" class="avatar lg logo" aria-label="Choose logo">${logo ? `<img src="${esc(logo)}" alt="">` : icon('camera')}</button>
          <small class="note">Shop logo <i>(optional)</i></small>
        </div>
        <label>Shop name<input class="input" name="name" maxlength="60" value="${esc(s.name)}" placeholder="e.g. Bole Fashion House"></label>
        <label>City<select class="input" name="city"><option value="">Choose city</option>
          ${ui.cities.map((c) => `<option${s.city === c ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>Phone number<input class="input" name="phone" type="tel" value="${esc(s.phone)}" placeholder="09 11 22 33 44"></label>
        <label>Owner's Telegram username
          <div class="prefix"><span>@</span><input class="input" name="telegram" value="${esc(s.telegram)}" placeholder="username"></div>
          <small class="note">Buyers message this account. The shop links to it automatically when this person opens Waga.</small></label>
        <label><span>About the shop <i>(optional)</i></span><textarea class="input" name="description" maxlength="500" placeholder="What they sell, where to find them">${esc(s.description)}</textarea></label>
        <button class="btn block">${shop ? 'Save changes' : 'Add shop'}</button>
        <div class="err"></div>
      </form>`);

    const logoBtn = $('.logo', d);
    logoBtn.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/jpeg,image/png,image/webp';
      input.onchange = async () => {
        const fd = new FormData();
        fd.append('image', await shrinkImage(input.files[0], 600), 'logo.jpg');
        logoBtn.style.opacity = '.5';
        try {
          const res = await fetch('/api/admin/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);
          logo = data.url;
          logoBtn.innerHTML = `<img src="${esc(logo)}" alt="">`;
        } catch (err) { toast(err.message || 'Upload failed', true); }
        logoBtn.style.opacity = '';
      };
      input.click();
    });

    const form = $('form', d);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button.block', form);
      btn.disabled = true;
      $('.err', form).textContent = '';
      try {
        const body = { ...Object.fromEntries(new FormData(form)), logo };
        const r = await api(shop ? `/shops/${shop.id}` : '/shops', { method: shop ? 'PUT' : 'POST', body });
        toast(shop ? 'Shop saved' : 'Shop added');
        loadStats();
        loadTable();
        openShop(r.id);
      } catch (err) {
        $('.err', form).textContent = err.message;
        btn.disabled = false;
      }
    });
  }

  token ? dashboard() : loginView();
})();
