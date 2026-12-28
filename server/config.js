const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || './data');

module.exports = {
  ROOT,
  DATA_DIR,
  UPLOAD_DIR: path.join(DATA_DIR, 'uploads'),
  PORT: Number(process.env.PORT) || 3000,
  BOT_TOKEN: process.env.BOT_TOKEN || '',
  TELEGRAM_API: (process.env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/$/, ''), // changed only in tests
  PUBLIC_URL: (process.env.PUBLIC_URL || '').replace(/\/$/, ''),
  APP_LINK: (process.env.APP_LINK || '').replace(/\/$/, ''),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  // Signs admin sign-ins. Optional: if not set it is derived from the admin password and bot token,
  // so sign-ins survive restarts and changing the password signs everyone out.
  SESSION_SECRET: process.env.SESSION_SECRET
    || (process.env.ADMIN_PASSWORD
      ? crypto.createHash('sha256').update(`waga-session:${process.env.ADMIN_PASSWORD}:${process.env.BOT_TOKEN || ''}`).digest('hex')
      : crypto.randomBytes(32).toString('hex')),
  // Your Telegram username; people who want to open a shop are sent here
  SUPPORT_TELEGRAM: (process.env.SUPPORT_TELEGRAM || '').replace(/^@/, ''),
  DEV_MODE: process.env.DEV_MODE === 'true',

  // What can be sold on Waga. Edit these lists to change the categories.
  CATALOG: {
    phones: {
      label: 'Phones',
      subcategories: ['Smartphones', 'Accessories'],
      sizes: [],
    },
    clothing: {
      label: 'Clothing',
      subcategories: ['Men', 'Women', 'Kids'],
      sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45'],
    },
  },
  // Types that are not open yet. They show blurred with a "Coming soon" tag, can't be opened,
  // and sellers can't list items in them. Remove a name to open that type.
  COMING_SOON: ['Men', 'Women', 'Kids'],
  // Brand buttons shown inside a type (e.g. Smartphones). An item matches a brand when its
  // brand field or its title contains one of the words.
  SUB_BRANDS: {
    Smartphones: [
      { id: 'apple', label: 'Apple', words: ['apple', 'iphone'] },
      { id: 'samsung', label: 'Samsung', words: ['samsung', 'galaxy'] },
    ],
  },
  CONDITIONS: { new: 'Brand new', used: 'Used' },
  // Offers shoppers send to the sellers channel
  OFFER_LIMITS: { open: 5, perDay: 10, maxDays: 30 }, // per shopper; a deadline is at most maxDays away
  COMPLAINT_REASONS: {
    scam: 'Scam or fake item',
    rude: 'Rude or threatening',
    calls: 'Keeps calling me',
    price: 'Changed the price',
    other: 'Something else',
  },
  CITIES: [
    'Addis Ababa', 'Adama', 'Bahir Dar', 'Hawassa', 'Mekelle', 'Dire Dawa',
    'Gondar', 'Jimma', 'Dessie', 'Harar', 'Arba Minch', 'Shashemene',
  ],
};
