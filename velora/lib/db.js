/**
 * Database layer — Neon Postgres when DATABASE_URL is set, else JSON files (local).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const USE_NEON = !!process.env.DATABASE_URL;

let sql = null;
if (USE_NEON) {
  const { neon } = require('@neondatabase/serverless');
  sql = neon(process.env.DATABASE_URL);
}

function readJSON(file, fallback) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {}
  return fallback;
}
function writeJSON(file, data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

// ---------- Products ----------
async function getProducts() {
  if (USE_NEON) {
    const rows = await sql`SELECT id, name, col, price, sale, stock, low_stock AS "lowStock", sku, img, url FROM products ORDER BY name`;
    return rows;
  }
  return readJSON(path.join(DATA_DIR, 'products.json'), []);
}

async function getProduct(id) {
  if (USE_NEON) {
    const rows = await sql`SELECT id, name, col, price, sale, stock, low_stock AS "lowStock", sku, img, url FROM products WHERE id = ${id}`;
    return rows[0] || null;
  }
  return (await getProducts()).find(p => p.id === id) || null;
}

async function updateProduct(id, fields) {
  if (USE_NEON) {
    const p = await getProduct(id);
    if (!p) return null;
    const stock = fields.stock != null ? Math.floor(fields.stock) : p.stock;
    const lowStock = fields.lowStock != null ? Math.floor(fields.lowStock) : p.lowStock;
    const price = fields.price != null ? fields.price : p.price;
    const sale = fields.sale !== undefined ? fields.sale : p.sale;
    const name = fields.name != null ? fields.name : p.name;
    const sku = fields.sku != null ? fields.sku : p.sku;
    await sql`
      UPDATE products SET
        stock = ${stock}, low_stock = ${lowStock}, price = ${price},
        sale = ${sale}, name = ${name}, sku = ${sku}, updated_at = NOW()
      WHERE id = ${id}
    `;
    return getProduct(id);
  }
  const products = readJSON(path.join(DATA_DIR, 'products.json'), []);
  const idx = products.findIndex(p => p.id === id);
  if (idx === -1) return null;
  if (fields.stock != null) products[idx].stock = Math.floor(fields.stock);
  if (fields.lowStock != null) products[idx].lowStock = Math.floor(fields.lowStock);
  if (fields.price != null) products[idx].price = fields.price;
  if (fields.sale !== undefined) products[idx].sale = fields.sale;
  if (fields.name) products[idx].name = fields.name;
  if (fields.sku) products[idx].sku = fields.sku;
  writeJSON(path.join(DATA_DIR, 'products.json'), products);
  return products[idx];
}

async function adjustStock(id, delta) {
  if (USE_NEON) {
    await sql`UPDATE products SET stock = GREATEST(0, stock + ${Math.floor(delta)}), updated_at = NOW() WHERE id = ${id}`;
    return getProduct(id);
  }
  const p = await getProduct(id);
  if (!p) return null;
  return updateProduct(id, { stock: Math.max(0, (p.stock || 0) + Math.floor(delta)) });
}

async function decrementStock(items) {
  // items: [{id, qty}]
  if (USE_NEON) {
    for (const item of items) {
      const qty = Number(item.qty) || 1;
      const rows = await sql`
        UPDATE products SET stock = stock - ${qty}, updated_at = NOW()
        WHERE id = ${item.id} AND stock >= ${qty}
        RETURNING id, stock
      `;
      if (!rows.length) {
        const p = await getProduct(item.id);
        throw new Error(p && p.stock <= 0 ? (p.name + ' is out of stock') : ('Only ' + (p ? p.stock : 0) + ' left for ' + (p ? p.name : item.id)));
      }
    }
    return;
  }
  const products = readJSON(path.join(DATA_DIR, 'products.json'), []);
  const byId = {};
  products.forEach(p => { byId[p.id] = p; });
  for (const item of items) {
    const p = byId[item.id];
    const qty = Number(item.qty) || 1;
    if (!p) throw new Error('Unknown product: ' + item.id);
    if (typeof p.stock === 'number' && p.stock < qty) {
      throw new Error(p.stock <= 0 ? (p.name + ' is out of stock') : ('Only ' + p.stock + ' left for ' + p.name));
    }
  }
  for (const item of items) {
    const p = byId[item.id];
    const qty = Number(item.qty) || 1;
    if (typeof p.stock === 'number') p.stock = Math.max(0, p.stock - qty);
  }
  writeJSON(path.join(DATA_DIR, 'products.json'), products);
}

// ---------- Orders ----------
async function createOrder(order) {
  if (USE_NEON) {
    await sql`
      INSERT INTO orders (no, name, phone, district, address, note, pay, trx, items, sub, ship, total, status, payment_status, payment_message, paid, gateway, history)
      VALUES (
        ${order.no}, ${order.name}, ${order.phone}, ${order.district}, ${order.address},
        ${order.note || ''}, ${order.pay}, ${order.trx || null},
        ${JSON.stringify(order.items)}, ${order.sub}, ${order.ship}, ${order.total},
        ${order.status || 'placed'}, ${order.paymentStatus || null}, ${order.paymentMessage || null},
        ${!!order.paid}, ${order.gateway || null}, ${JSON.stringify(order.history || [])}
      )
    `;
    return order;
  }
  const file = path.join(DATA_DIR, 'orders.json');
  const orders = readJSON(file, []);
  orders.unshift(order);
  if (orders.length > 1000) orders.length = 1000;
  writeJSON(file, orders);
  return order;
}

async function getOrder(no) {
  if (USE_NEON) {
    const rows = await sql`SELECT * FROM orders WHERE lower(no) = ${String(no).toLowerCase()}`;
    if (!rows[0]) return null;
    return mapOrder(rows[0]);
  }
  const orders = readJSON(path.join(DATA_DIR, 'orders.json'), []);
  return orders.find(x => x.no.toLowerCase() === String(no).toLowerCase()) || null;
}

async function listOrders({ status, q, limit = 100 } = {}) {
  if (USE_NEON) {
    let rows;
    if (status && status !== 'all') {
      rows = await sql`SELECT * FROM orders WHERE status = ${status} OR payment_status = ${status} ORDER BY created_at DESC LIMIT ${limit}`;
    } else {
      rows = await sql`SELECT * FROM orders ORDER BY created_at DESC LIMIT ${limit}`;
    }
    let list = rows.map(mapOrder);
    if (q) {
      const qq = q.toLowerCase();
      list = list.filter(o => (o.no + o.name + o.phone + (o.district || '')).toLowerCase().includes(qq));
    }
    return list;
  }
  let list = readJSON(path.join(DATA_DIR, 'orders.json'), []);
  if (status && status !== 'all') list = list.filter(o => o.status === status || o.paymentStatus === status);
  if (q) {
    const qq = q.toLowerCase();
    list = list.filter(o => (o.no + o.name + o.phone + (o.district || '')).toLowerCase().includes(qq));
  }
  return list.slice(0, limit);
}

async function updateOrder(no, fields) {
  if (USE_NEON) {
    const o = await getOrder(no);
    if (!o) return null;
    const status = fields.status || o.status;
    const history = fields.history || o.history || [];
    const paid = fields.paid != null ? fields.paid : o.paid;
    const paymentStatus = fields.paymentStatus || o.paymentStatus;
    const paymentMessage = fields.paymentMessage || o.paymentMessage;
    const courier = fields.courier != null ? fields.courier : o.courier;
    const trackingId = fields.trackingId != null ? fields.trackingId : o.trackingId;
    await sql`
      UPDATE orders SET
        status = ${status},
        history = ${JSON.stringify(history)},
        paid = ${!!paid},
        payment_status = ${paymentStatus},
        payment_message = ${paymentMessage},
        courier = ${courier || null},
        tracking_id = ${trackingId || null}
      WHERE no = ${o.no}
    `;
    return getOrder(o.no);
  }
  const file = path.join(DATA_DIR, 'orders.json');
  const orders = readJSON(file, []);
  const idx = orders.findIndex(x => x.no.toLowerCase() === String(no).toLowerCase());
  if (idx === -1) return null;
  Object.assign(orders[idx], fields);
  writeJSON(file, orders);
  return orders[idx];
}

function mapOrder(row) {
  return {
    no: row.no,
    name: row.name,
    phone: row.phone,
    district: row.district,
    address: row.address,
    note: row.note,
    pay: row.pay,
    trx: row.trx,
    items: typeof row.items === 'string' ? JSON.parse(row.items) : row.items,
    sub: row.sub,
    ship: row.ship,
    total: row.total,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMessage: row.payment_message,
    paid: row.paid,
    gateway: row.gateway,
    courier: row.courier,
    trackingId: row.tracking_id,
    history: typeof row.history === 'string' ? JSON.parse(row.history) : (row.history || []),
    date: row.created_at
  };
}

async function orderStats() {
  const orders = await listOrders({ limit: 500 });
  const today = new Date().toISOString().slice(0, 10);
  const todayOrders = orders.filter(o => String(o.date || '').startsWith(today));
  const paid = orders.filter(o => o.paid);
  const pending = orders.filter(o => o.paymentStatus === 'pending' || o.status === 'placed');
  const revenue = paid.reduce((s, o) => s + (o.total || 0), 0);
  const byStatus = {};
  orders.forEach(o => { byStatus[o.status] = (byStatus[o.status] || 0) + 1; });
  return {
    totalOrders: orders.length,
    todayOrders: todayOrders.length,
    pending: pending.length,
    paidCount: paid.length,
    revenue,
    byStatus,
    recent: orders.slice(0, 8)
  };
}

// ---------- Settings ----------
async function getSettings() {
  if (USE_NEON) {
    const rows = await sql`SELECT key, value FROM settings`;
    const s = { tracking: null, seo: null, updatedAt: null };
    rows.forEach(r => {
      s[r.key] = typeof r.value === 'string' ? JSON.parse(r.value) : r.value;
    });
    if (!s.tracking) s.tracking = { fbPixelIds: [], ga4: '', gtm: '', tiktok: '', currency: 'BDT', events: {} };
    if (!s.seo) s.seo = { siteName: 'Velora', pages: {}, redirects: [] };
    return s;
  }
  return readJSON(path.join(DATA_DIR, 'settings.json'), {
    tracking: { fbPixelIds: [], ga4: '', gtm: '', tiktok: '', currency: 'BDT', events: {} },
    seo: { siteName: 'Velora', pages: {}, redirects: [] }
  });
}

async function saveTracking(tracking) {
  if (USE_NEON) {
    await sql`
      INSERT INTO settings (key, value, updated_at) VALUES ('tracking', ${JSON.stringify(tracking)}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET value = ${JSON.stringify(tracking)}::jsonb, updated_at = NOW()
    `;
    return tracking;
  }
  const s = await getSettings();
  s.tracking = tracking;
  s.updatedAt = new Date().toISOString();
  writeJSON(path.join(DATA_DIR, 'settings.json'), s);
  try {
    const js = 'window.VELORA_TRACKING = ' + JSON.stringify(tracking, null, 2) + ';\n';
    fs.writeFileSync(path.join(ROOT, 'assets/js/tracking-config.js'), js, 'utf8');
  } catch (e) {}
  return tracking;
}

async function saveSeo(seo) {
  if (USE_NEON) {
    await sql`
      INSERT INTO settings (key, value, updated_at) VALUES ('seo', ${JSON.stringify(seo)}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET value = ${JSON.stringify(seo)}::jsonb, updated_at = NOW()
    `;
    return seo;
  }
  const s = await getSettings();
  s.seo = seo;
  s.updatedAt = new Date().toISOString();
  writeJSON(path.join(DATA_DIR, 'settings.json'), s);
  if (seo.robots) {
    try { fs.writeFileSync(path.join(ROOT, 'robots.txt'), seo.robots, 'utf8'); } catch (e) {}
  }
  return seo;
}

module.exports = {
  USE_NEON,
  getProducts, getProduct, updateProduct, adjustStock, decrementStock,
  createOrder, getOrder, listOrders, updateOrder, orderStats,
  getSettings, saveTracking, saveSeo
};
