# Waga

A marketplace for **clothing and phones** that runs as a **Telegram Mini App**.
You register shops in a simple **admin console**; shop owners then post their items from Telegram.
Buyers browse, save items, and message or call the seller.

| Part | Address | Who uses it |
|---|---|---|
| Mini App | `https://your-domain/` (opened from your Telegram bot) | Buyers and shops |
| Admin console | `https://your-domain/admin` | You |

## What's inside

**Buyers:** home page (banners, categories, Apple and Samsung buttons, most viewed, new arrivals), categories (Men, Women, Kids, Shoes, Traditional, Bags · Smartphones, Basic Phones, Tablets, Accessories), search with filters (condition, city, price, sort), item page with photo gallery, shop pages, saved items, "Message" (opens Telegram chat) and "Call" buttons.

**Shops:** add items with up to 6 photos (photos are shrunk on the phone before upload, which helps on mobile data), edit, mark as sold, delete, see views, and update their shop details. Shops cannot sign themselves up — people who want to sell see a **Contact Waga** button that opens a chat with you.

**Admin:** sign in with a password, **add shops**, activate / deactivate any shop with one switch, hide or delete any item, search everything. When you switch a shop on or off, the bot tells the owner on Telegram.

**How a shop gets connected to its owner**
1. In the admin console click **Add shop** and fill in the name, city, phone and the owner's **Telegram username**.
2. When that person opens Waga, the shop appears in their **My shop** tab automatically.
3. If they have no Telegram username (or you typed it wrong), open the shop in the console and send them its **6-letter shop code**. They enter it in **My shop → Already registered?**.
4. Linked the wrong person? Open the shop and press **Unlink** — the shop gets a new code.

A deactivated shop and all its items disappear for buyers.

## Offers: shoppers tell sellers what they would pay

On an item page a shopper taps **Make an offer** and enters a price, new or used, and a deadline. The bot posts it in your **private sellers channel**, with the shopper's name but not their number.

- **Shoppers** share their phone number once; Telegram confirms it is theirs. Their offers are in **Saved → My offers**, with the sellers who have their number. They can cancel an offer or report a seller there.
- **Sellers** open the channel from **My shop**. The bot lets in only people with an active Waga shop. **Show phone** sends them the number in a private message with a **Copy number** button.
- **At the deadline** (the end of that day, Ethiopia time) the post is deleted and the number is taken out of the bot's private messages. If Telegram refuses to delete an older post, it is changed to "Closed".
- **You** see every offer in the console under **Offers**: which seller opened which number and when. Search by the shopper's name or phone number. For a complaint you can call both sides, warn the seller, block them from offers, and mark it as solved (the bot tells the shopper). New complaints are also sent to `SUPPORT_TELEGRAM`.

**Connect the channel (once):**
1. In Telegram create a **private channel** and add your bot as an administrator that can post messages, delete messages and add subscribers.
2. In the console open **Offers** and press **Connect** next to your channel. If it isn't listed, post any message in it and press **Refresh**.

Until a channel is connected, "Make an offer" is hidden. The limits (5 open offers per shopper, 10 a day, 30 days ahead) are in `OFFER_LIMITS` in `server/config.js`.

## Run it on your computer

Needs **Node.js 22.13 or newer** (`node -v`).

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm run seed
```

```bash
npm run dev
```

Open http://localhost:3000 for the app and http://localhost:3000/admin for the console (password: `ADMIN_PASSWORD` from `.env`).

With `DEV_MODE=true` the app works in a normal browser with a test user. Add `?as=1002` to the URL to act as a different test user (for example `http://localhost:3000/?as=9002#/me` shows a demo shop owner's view). Test users are called `@test<number>`, e.g. `?as=1002` is `@test1002` — add a shop for that username in the console to try the linking.

`npm run seed` adds 6 demo shops and 22 items with drawn placeholder pictures. Don't run it on your live server. To wipe **all** data and start over: `npm run seed -- --reset`.

## Put it online (AletCloud)

AletCloud App hosting replaces the app's files on every deploy, so Waga keeps its data in a **PostgreSQL database** and its photos in a **bucket** — both survive deploys.

1. **Bot:** in Telegram open **@BotFather** → `/newbot` → copy the token.
2. **Database:** AletCloud → Databases → create **PostgreSQL** (Pro plan has daily backups).
3. **Bucket:** AletCloud → Object storage → create a **5 GB** bucket (private is fine — Waga serves photos itself).
4. **App:** App hosting → Create app → connect GitHub → pick this repository, branch `main`. The included `Dockerfile` is used.
5. **Connect** the database and the bucket to the app (this fills in `DATABASE_URL` and the bucket settings).
6. **Environment variables** on the app: `BOT_TOKEN`, `ADMIN_PASSWORD`, `PUBLIC_URL` (the app's https address) and `SUPPORT_TELEGRAM`. Leave `DEV_MODE` unset. (`SESSION_SECRET` is optional.)
7. **Redeploy.** The logs should say `Database: PostgreSQL server · Photos: bucket "…"`. If they show a ⚠️ warning, the database or bucket isn't connected yet.
8. Open your bot, send `/start`, tap **Open Waga**. The admin console is at `<your address>/admin`.
9. *(Optional)* In BotFather use `/newapp` to get a link like `https://t.me/YourBot/app` and set it as `APP_LINK` — this turns on the **Share** button on items.

Every push to `main` deploys again automatically. Don't run `npm run seed` against the live database.

## Settings (`.env`)

| Setting | What it does |
|---|---|
| `BOT_TOKEN` | Bot token from BotFather. Used to check that each user really comes from Telegram. |
| `PUBLIC_URL` | Your https address. Used for the bot's "Open Waga" button. |
| `APP_LINK` | Optional Mini App link for sharing items. |
| `ADMIN_PASSWORD` | Password for `/admin`. |
| `SESSION_SECRET` | Optional. Protects admin sign-ins; if empty it is derived from the admin password and bot token. |
| `SUPPORT_TELEGRAM` | Your Telegram username (no @). Used for the "Contact Waga" button. |
| `DEV_MODE` | `true` only for testing in a browser. **Must be `false` online.** |
| `DATABASE_URL` | PostgreSQL connection (filled in by AletCloud when you connect a database). Empty = built-in local database. |
| Bucket settings | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, endpoint and bucket name — filled in by AletCloud when you connect a bucket. Empty = local folder. |
| `DATA_DIR` | Local folder used only when there is no database/bucket (default `./data`). |

To change categories, sizes or the list of cities, edit `CATALOG` and `CITIES` in `server/config.js`.

## Files

```
server/
  index.js      all API routes (mini app + admin)
  db.js         PostgreSQL (server online, built-in PGlite on your computer)
  storage.js    photos: S3 bucket online, local folder on your computer
  auth.js       Telegram login check + admin sessions
  telegram.js   the bot (/start button, shop notifications)
  offers.js     offers in the sellers channel, "Show phone", deadlines
  config.js     settings, categories, cities
  seed.js       demo data
public/
  app/          the Telegram Mini App (index.html, app.js, styles.css)
  admin/        the admin console
  assets/       logo
data/           local database + photos when running on your computer
```
