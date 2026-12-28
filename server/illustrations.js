// Simple product drawings (SVG) used for demo/sample items. No photos needed.
const crypto = require('crypto');
const storage = require('./storage');

// ── Illustration generator (SVG) ─────────────────────────────
const W = 800;
const H = 920;
const shade = `<ellipse cx="400" cy="800" rx="230" ry="26" fill="#000" opacity=".08"/>`;
const wrap = (bg, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${bg}"/>` +
  `<circle cx="640" cy="160" r="190" fill="#fff" opacity=".25"/>${shade}${body}</svg>`;

const ART = {
  phone: (c, s1, s2) => `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s1}"/><stop offset="1" stop-color="${s2}"/></linearGradient></defs>
    <rect x="250" y="120" width="300" height="640" rx="54" fill="${c}"/>
    <rect x="266" y="136" width="268" height="608" rx="42" fill="url(#g)"/>
    <rect x="360" y="156" width="80" height="22" rx="11" fill="#111"/>
    <circle cx="330" cy="560" r="70" fill="#fff" opacity=".18"/><circle cx="470" cy="300" r="110" fill="#fff" opacity=".12"/>`,
  phoneBack: (c, lens) => `<rect x="250" y="120" width="300" height="640" rx="54" fill="${c}"/>
    <rect x="276" y="146" width="150" height="150" rx="38" fill="#000" opacity=".12"/>
    <circle cx="318" cy="190" r="30" fill="${lens}"/><circle cx="318" cy="190" r="16" fill="#0d0f12"/>
    <circle cx="384" cy="252" r="30" fill="${lens}"/><circle cx="384" cy="252" r="16" fill="#0d0f12"/>
    <circle cx="318" cy="252" r="30" fill="${lens}"/><circle cx="318" cy="252" r="16" fill="#0d0f12"/>
    <circle cx="390" cy="186" r="8" fill="#fff" opacity=".7"/>`,
  // Android-style back: lenses in a vertical line on the top-left
  galaxyBack: (c, lens) => `<rect x="250" y="120" width="300" height="640" rx="44" fill="${c}"/>
    <rect x="278" y="150" width="62" height="190" rx="31" fill="#000" opacity=".08"/>
    ${[185, 245, 305].map((y) => `<circle cx="309" cy="${y}" r="24" fill="${lens}"/><circle cx="309" cy="${y}" r="12" fill="#0d0f12"/>`).join('')}
    <circle cx="362" cy="180" r="7" fill="#fff" opacity=".7"/>`,
  basic: (c) => `<rect x="300" y="190" width="200" height="540" rx="46" fill="${c}"/>
    <rect x="325" y="225" width="150" height="150" rx="12" fill="#bcd7e6"/>
    ${[0, 1, 2, 3].map((r) => [0, 1, 2].map((k) => `<rect x="${330 + k * 50}" y="${420 + r * 70}" width="40" height="44" rx="12" fill="#fff" opacity=".85"/>`).join('')).join('')}`,
  tablet: (c, s1, s2) => `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s1}"/><stop offset="1" stop-color="${s2}"/></linearGradient></defs>
    <rect x="160" y="170" width="480" height="610" rx="46" fill="${c}"/>
    <rect x="182" y="192" width="436" height="566" rx="30" fill="url(#g)"/>
    <circle cx="300" cy="640" r="90" fill="#fff" opacity=".15"/>`,
  // Over-ear headphones: headband + two ear cups with cushions
  headphones: (c, cushion) => `<path d="M235 480 V390 A165 165 0 0 1 565 390 V480" fill="none" stroke="${c}" stroke-width="34" stroke-linecap="round"/>
    <path d="M262 400 A140 140 0 0 1 538 400" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="8" stroke-linecap="round"/>
    <rect x="180" y="440" width="125" height="235" rx="58" fill="${c}"/>
    <rect x="495" y="440" width="125" height="235" rx="58" fill="${c}"/>
    <rect x="281" y="470" width="36" height="175" rx="18" fill="${cushion}"/>
    <rect x="483" y="470" width="36" height="175" rx="18" fill="${cushion}"/>`,
  buds: (c) => `<rect x="250" y="360" width="300" height="300" rx="120" fill="${c}"/>
    <path d="M250 470h300" stroke="#000" stroke-opacity=".12" stroke-width="6"/>
    <circle cx="400" cy="560" r="10" fill="#7bd389"/>
    <path d="M300 330c0-80 40-120 80-120s50 40 30 80l-40 60" fill="none" stroke="${c}" stroke-width="40" stroke-linecap="round"/>`,
  tshirt: (c, accent) => `<path d="M290 160l-150 70 50 140 70-30v380h280V340l70 30 50-140-150-70c-10 50-50 80-110 80s-100-30-110-80z" fill="${c}"/>
    <path d="M290 160c10 50 50 80 110 80s100-30 110-80" fill="none" stroke="${accent}" stroke-width="14"/>`,
  jacket: (c, accent) => `<path d="M300 150l-130 60-50 520h110l20-360v400h300V430l20 300h110l-50-520-130-60-100 70z" fill="${c}"/>
    <path d="M400 220v530" stroke="${accent}" stroke-width="8"/><path d="M300 150l100 70 100-70" fill="none" stroke="${accent}" stroke-width="10"/>
    <rect x="300" y="470" width="60" height="10" rx="5" fill="${accent}"/><rect x="440" y="470" width="60" height="10" rx="5" fill="${accent}"/>`,
  dress: (c, accent) => `<path d="M340 140h120l10 120c40 30 50 80 40 130l110 380H180l110-380c-10-50 0-100 40-130z" fill="${c}"/>
    <path d="M300 390h200" stroke="${accent}" stroke-width="18"/>`,
  kemis: () => `<path d="M320 140h160l40 60 120 60-40 120-70-30 50 420H220l50-420-70 30-40-120 120-60z" fill="#fbfaf5" stroke="#e7e3d6" stroke-width="4"/>
    <path d="M370 150v230h60V150" fill="none" stroke="#10773f" stroke-width="14"/>
    <path d="M378 200h44M378 240h44M378 280h44M378 320h44" stroke="#fbaa10" stroke-width="8"/>
    <rect x="226" y="700" width="348" height="24" fill="#10773f"/><rect x="224" y="726" width="352" height="12" fill="#fbaa10"/><rect x="222" y="740" width="356" height="10" fill="#d64545"/>`,
  sneaker: (c, sole) => `<path d="M150 560c0-60 20-150 60-170 40 20 80 30 120 10l40-60c60 40 150 120 260 150 40 10 60 40 60 80v40H150z" fill="${c}"/>
    <rect x="140" y="610" width="560" height="60" rx="30" fill="${sole}"/>
    <path d="M330 420l40 40M360 400l40 40M390 380l40 40" stroke="#fff" stroke-width="10" stroke-linecap="round"/>`,
  bag: (c, accent) => `<path d="M310 300c0-90 40-140 90-140s90 50 90 140" fill="none" stroke="${accent}" stroke-width="22"/>
    <rect x="200" y="290" width="400" height="450" rx="50" fill="${c}"/>
    <rect x="370" y="380" width="60" height="40" rx="10" fill="${accent}"/>`,
};

async function makeImage(bg, art, ...args) {
  const name = `${crypto.randomBytes(12).toString('hex')}.svg`;
  await storage.save(name, Buffer.from(wrap(bg, ART[art](...args))), 'image/svg+xml');
  return `/uploads/${name}`;
}


module.exports = { ART, makeImage };
