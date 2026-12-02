# Velora — Men's Shirts

Full-stack store ready for **Vercel** + **Neon Postgres**.

## Features

- Storefront: shop, cart, checkout, COD / bKash / Nagad / Card
- Inventory with live stock + admin controls
- Orders, payments, tracking
- Admin: login, orders, products/stock, **Pixels & Tracking**, **SEO**
- Local mode uses JSON files; production uses Neon

---

## Deploy on Vercel + Neon

### 1. Create a Neon database

1. Go to [neon.tech](https://neon.tech) → New Project  
2. Copy the **connection string** (`DATABASE_URL`)

### 2. Run the schema + seed

In Neon **SQL Editor**, paste and run the contents of `sql/schema.sql`.

Then seed products (from your machine):

```bash
cd velora
npm install
DATABASE_URL="postgresql://..." node scripts/setup-db.js
```

Or insert products manually in the SQL editor from `data/products.json`.

### 3. Deploy to Vercel

```bash
npm i -g vercel
vercel login
vercel
```

In the Vercel dashboard → **Settings → Environment Variables**, add:

| Name | Value |
|------|--------|
| `DATABASE_URL` | your Neon connection string |
| `ADMIN_TOKEN` | long random string |
| `ADMIN_PASSWORD` | your admin password |

Redeploy after adding env vars:

```bash
vercel --prod
```

### 4. Admin login

- URL: `https://your-app.vercel.app/admin/login.html`
- User: `admin`
- Password: value of `ADMIN_PASSWORD` (default `velora2026`)

---

## Local development

Without Neon (JSON files):

```bash
npm install   # optional, only needed for Neon driver
npm start     # node server.js on PORT 3456
```

With Neon locally:

```bash
export DATABASE_URL="postgresql://..."
export ADMIN_TOKEN="dev-token"
npm start
```

---

## API overview

| Endpoint | Auth | Description |
|----------|------|-------------|
| `GET /api/health` | — | Health + db mode |
| `GET /api/products` | — | Product list + stock |
| `POST /api/orders` | — | Create order |
| `GET /api/settings/tracking` | — | Pixel config |
| `POST /api/admin/login` | — | Get admin token |
| `GET /api/admin/orders` | token | List orders |
| `GET/PATCH /api/admin/products/:id` | token | Inventory |
| `POST /api/admin/settings/tracking` | token | Save pixels |
| `POST /api/admin/settings/seo` | token | Save SEO |

Header for admin: `X-Admin-Token: <ADMIN_TOKEN>`

---

## Project structure

```
api/[...path].js   → Vercel serverless API
lib/db.js          → Neon or JSON storage
server.js          → Local Node server (same features)
sql/schema.sql     → Postgres schema
data/              → JSON fallback + product seed
admin/             → Admin panel
```

---

## Notes

- Cart stays in the browser (localStorage); orders and stock are server-side.
- Change `ADMIN_TOKEN` and `ADMIN_PASSWORD` before going live.
- Card payment is a mock gateway — swap for SSLCommerz when ready.
- Pixels & SEO are editable in Admin and applied live via the API.
