/**
 * Velora Store Backend — full featured
 * Pure Node.js (no external deps)
 *
 * Features:
 *  - Static storefront + SPA-style admin
 *  - Orders persisted in data/orders.json
 *  - Payments: COD, bKash, Nagad, Card (mock gateway + SSLCommerz-style structure)
 *  - Admin API: list/update orders, dashboard stats, simple token auth
 *  - Cart remains client-side for speed
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const crypto = require('crypto');

const PORT = process.env.PORT || 3456;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const PRODUCTS_FILE = path.join(DATA_DIR, 'products.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'velora-admin-2026'; // change in production

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- helpers ----------
function readJSON(file, fallback) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {}
  return fallback;
}
function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}
function send(res, status, body, type = 'application/json') {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Token',
    'Cache-Control': type.includes('html') || type.includes('json') ? 'no-cache' : 'public, max-age=3600'
  });
  res.end(data);
}
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', c => { buf += c; if (buf.length > 2e6) reject(new Error('too large')); });
    req.on('end', () => {
      try { resolve(buf ? JSON.parse(buf) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}
function mime(ext) {
  const map = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.xml': 'application/xml', '.txt': 'text/plain'
  };
  return map[ext] || 'application/octet-stream';
}
function genOrderNo() {
  const t = Date.now().toString().slice(-8);
  const r = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `VL${t}${r}`;
}
function getToken(req) {
  const h = req.headers['authorization'] || req.headers['x-admin-token'] || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return h.trim();
}
function requireAdmin(req, res) {
  const token = getToken(req);
  if (token !== ADMIN_TOKEN) {
    send(res, 401, { error: 'Unauthorized. Set X-Admin-Token or Authorization: Bearer <token>' });
    return false;
  }
  return true;
}

// Seed products
function seedProducts() {
  if (fs.existsSync(PRODUCTS_FILE)) return;
  const products = [
    { id: 'classic-white-oxford-shirt', name: 'Classic White Oxford Shirt', price: 2290, sale: 1890, col: 'oxford' },
    { id: 'navy-slim-fit-formal-shirt', name: 'Navy Slim-Fit Formal Shirt', price: 2490, sale: null, col: 'formal' },
    { id: 'sky-blue-pinpoint-formal-shirt', name: 'Sky Blue Pinpoint Formal Shirt', price: 2390, sale: 1990, col: 'formal' },
    { id: 'black-premium-cotton-shirt', name: 'Black Premium Cotton Shirt', price: 2690, sale: null, col: 'formal' },
    { id: 'olive-utility-casual-shirt', name: 'Olive Utility Casual Shirt', price: 2190, sale: null, col: 'casual' },
    { id: 'blue-gingham-check-shirt', name: 'Blue Gingham Check Shirt', price: 1890, sale: 1590, col: 'checks' },
    { id: 'maroon-check-casual-shirt', name: 'Maroon Check Casual Shirt', price: 2090, sale: null, col: 'checks' },
    { id: 'striped-linen-blend-shirt', name: 'Striped Linen Blend Shirt', price: 2390, sale: null, col: 'linen' },
    { id: 'beige-linen-summer-shirt', name: 'Beige Linen Summer Shirt', price: 2190, sale: 1890, col: 'linen' },
    { id: 'indigo-denim-shirt', name: 'Indigo Denim Shirt', price: 2790, sale: 2390, col: 'denim' },
    { id: 'band-collar-cotton-shirt', name: 'Band Collar Cotton Shirt', price: 1990, sale: null, col: 'casual' },
    { id: 'printed-resort-shirt', name: 'Printed Resort Shirt', price: 2290, sale: null, col: 'printed' }
  ];
  writeJSON(PRODUCTS_FILE, products);
}
seedProducts();

// ---------- payment processing ----------
// Structure mirrors SSLCommerz / local wallet flows so you can swap in real keys later
function processPayment(order) {
  const pay = order.pay;
  if (pay === 'cod') {
    return { status: 'pending', message: 'Cash on Delivery — pay when the shirt arrives', paid: false };
  }
  if (pay === 'bkash' || pay === 'nagad') {
    const trx = (order.trx || '').trim().toUpperCase();
    if (!trx || trx.length < 6) {
      return { status: 'failed', message: 'Valid transaction ID is required for ' + (pay === 'bkash' ? 'bKash' : 'Nagad'), paid: false };
    }
    // Simulated verification success
    return {
      status: 'paid',
      message: (pay === 'bkash' ? 'bKash' : 'Nagad') + ' payment verified · TRX ' + trx,
      paid: true,
      trx,
      gateway: pay
    };
  }
  if (pay === 'card' || pay === 'sslcommerz') {
    return { status: 'awaiting_gateway', message: 'Redirecting to secure payment page…', paid: false, gateway: 'sslcommerz' };
  }
  return { status: 'failed', message: 'Unknown payment method', paid: false };
}

// ---------- API ----------
async function handleApi(req, res, pathname) {
  if (req.method === 'OPTIONS') return send(res, 204, '');

  // Public health
  if (pathname === '/api/health' && req.method === 'GET') {
    return send(res, 200, { ok: true, time: new Date().toISOString(), version: '2.0' });
  }

  // Products (public — includes stock)
  if (pathname === '/api/products' && req.method === 'GET') {
    return send(res, 200, readJSON(PRODUCTS_FILE, []));
  }

  // Single product
  const prodMatch = pathname.match(/^\/api\/products\/([a-z0-9-]+)$/i);
  if (prodMatch && req.method === 'GET') {
    const products = readJSON(PRODUCTS_FILE, []);
    const p = products.find(x => x.id === prodMatch[1]);
    if (!p) return send(res, 404, { error: 'Product not found' });
    return send(res, 200, p);
  }

  // Public: get single order by number
  const orderMatch = pathname.match(/^\/api\/orders\/([A-Z0-9]+)$/i);
  if (orderMatch && req.method === 'GET') {
    const orders = readJSON(ORDERS_FILE, []);
    const o = orders.find(x => x.no.toLowerCase() === orderMatch[1].toLowerCase());
    if (!o) return send(res, 404, { error: 'Order not found' });
    return send(res, 200, {
      no: o.no, name: o.name, phone: o.phone, district: o.district, address: o.address,
      pay: o.pay, sub: o.sub, ship: o.ship, total: o.total, date: o.date,
      status: o.status, paymentStatus: o.paymentStatus, paymentMessage: o.paymentMessage,
      items: o.items, paid: o.paid
    });
  }

  // Create order + inventory check & decrement
  if (pathname === '/api/orders' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const { name, phone, district, address, note, pay, trx, items, sub, ship } = body;

      if (!name || !phone || !district || !address || !pay || !Array.isArray(items) || !items.length) {
        return send(res, 400, { error: 'Missing required fields' });
      }
      const ph = String(phone).replace(/[\s-]/g, '');
      if (!/^(\+?88)?01[3-9]\d{8}$/.test(ph)) {
        return send(res, 400, { error: 'Invalid Bangladeshi mobile number' });
      }
      if (!['cod', 'bkash', 'nagad', 'card', 'sslcommerz'].includes(pay)) {
        return send(res, 400, { error: 'Invalid payment method' });
      }

      // Inventory check
      const products = readJSON(PRODUCTS_FILE, []);
      const byId = {};
      products.forEach(p => { byId[p.id] = p; });
      for (const item of items) {
        const p = byId[item.id];
        const qty = Number(item.qty) || 1;
        if (!p) return send(res, 400, { error: 'Unknown product: ' + item.id });
        if (typeof p.stock === 'number' && p.stock < qty) {
          return send(res, 400, {
            error: p.stock <= 0
              ? (p.name + ' is out of stock')
              : ('Only ' + p.stock + ' left for ' + p.name)
          });
        }
      }

      // Decrement stock
      for (const item of items) {
        const p = byId[item.id];
        const qty = Number(item.qty) || 1;
        if (typeof p.stock === 'number') p.stock = Math.max(0, p.stock - qty);
      }
      writeJSON(PRODUCTS_FILE, products);

      const orderNo = genOrderNo();
      const total = Number(sub || 0) + Number(ship || 0);

      const order = {
        no: orderNo,
        name: String(name).trim(),
        phone: ph,
        district,
        address: String(address).trim(),
        note: note ? String(note).trim() : '',
        pay,
        trx: trx || null,
        items: items.map(i => ({
          id: i.id, name: i.name, size: i.size, color: i.color || null,
          qty: Number(i.qty) || 1, price: Number(i.price)
        })),
        sub: Number(sub), ship: Number(ship), total,
        date: new Date().toISOString(),
        status: 'placed',
        history: [{ at: new Date().toISOString(), status: 'placed', note: 'Order placed by customer' }]
      };

      const payment = processPayment(order);
      order.paymentStatus = payment.status;
      order.paymentMessage = payment.message;
      order.paid = !!payment.paid;
      if (payment.trx) order.trx = payment.trx;
      if (payment.gateway) order.gateway = payment.gateway;

      if (payment.status === 'failed') {
        // restore stock on payment failure
        for (const item of items) {
          const p = byId[item.id];
          if (p && typeof p.stock === 'number') p.stock += Number(item.qty) || 1;
        }
        writeJSON(PRODUCTS_FILE, products);
        return send(res, 400, { error: payment.message });
      }

      const orders = readJSON(ORDERS_FILE, []);
      orders.unshift(order);
      if (orders.length > 1000) orders.length = 1000;
      writeJSON(ORDERS_FILE, orders);

      if (pay === 'card' || pay === 'sslcommerz') {
        return send(res, 200, {
          ok: true,
          order: orderNo,
          redirect: '/pay/card.html?o=' + orderNo + '&t=' + total
        });
      }

      return send(res, 201, {
        ok: true,
        order: orderNo,
        paymentStatus: order.paymentStatus,
        message: order.paymentMessage,
        total: order.total
      });
    } catch (e) {
      console.error(e);
      return send(res, 500, { error: 'Server error' });
    }
  }


  // Confirm card payment (mock gateway callback)
  if (pathname === '/api/pay/card/confirm' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      const { order: no } = body;
      const orders = readJSON(ORDERS_FILE, []);
      const idx = orders.findIndex(x => x.no === no);
      if (idx === -1) return send(res, 404, { error: 'Order not found' });
      orders[idx].paymentStatus = 'paid';
      orders[idx].paid = true;
      orders[idx].paymentMessage = 'Card payment successful (mock gateway)';
      orders[idx].status = 'confirmed';
      orders[idx].history = orders[idx].history || [];
      orders[idx].history.push({ at: new Date().toISOString(), status: 'confirmed', note: 'Payment received via card' });
      writeJSON(ORDERS_FILE, orders);
      return send(res, 200, { ok: true, order: no });
    } catch (e) {
      return send(res, 500, { error: 'Server error' });
    }
  }

  // ========== ADMIN API ==========
  // Login (simple token)
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      // Demo credentials: admin / velora2026
      if (body.user === 'admin' && body.pass === 'velora2026') {
        return send(res, 200, { ok: true, token: ADMIN_TOKEN, name: 'Admin' });
      }
      return send(res, 401, { error: 'Invalid credentials' });
    } catch (e) {
      return send(res, 500, { error: 'Server error' });
    }
  }

  // Dashboard stats
  if (pathname === '/api/admin/stats' && req.method === 'GET') {
    if (!requireAdmin(req, res)) return;
    const orders = readJSON(ORDERS_FILE, []);
    const today = new Date().toISOString().slice(0, 10);
    const todayOrders = orders.filter(o => (o.date || '').startsWith(today));
    const paid = orders.filter(o => o.paid);
    const pending = orders.filter(o => o.paymentStatus === 'pending' || o.status === 'placed');
    const revenue = paid.reduce((s, o) => s + (o.total || 0), 0);
    const byStatus = {};
    orders.forEach(o => { byStatus[o.status] = (byStatus[o.status] || 0) + 1; });
    return send(res, 200, {
      totalOrders: orders.length,
      todayOrders: todayOrders.length,
      pending: pending.length,
      paidCount: paid.length,
      revenue,
      byStatus,
      recent: orders.slice(0, 8)
    });
  }

  // List orders (admin)
  if (pathname === '/api/admin/orders' && req.method === 'GET') {
    if (!requireAdmin(req, res)) return;
    const orders = readJSON(ORDERS_FILE, []);
    const u = new URL(req.url, 'http://x');
    const status = u.searchParams.get('status');
    const q = (u.searchParams.get('q') || '').toLowerCase();
    let list = orders;
    if (status && status !== 'all') list = list.filter(o => o.status === status || o.paymentStatus === status);
    if (q) list = list.filter(o =>
      (o.no + o.name + o.phone + o.district).toLowerCase().includes(q)
    );
    return send(res, 200, { orders: list.slice(0, 100), total: list.length });
  }

  // Update order status
  if (pathname.match(/^\/api\/admin\/orders\/[A-Z0-9]+$/i) && (req.method === 'PATCH' || req.method === 'PUT')) {
    if (!requireAdmin(req, res)) return;
    try {
      const no = pathname.split('/').pop();
      const body = await parseBody(req);
      const orders = readJSON(ORDERS_FILE, []);
      const idx = orders.findIndex(x => x.no.toLowerCase() === no.toLowerCase());
      if (idx === -1) return send(res, 404, { error: 'Order not found' });

      const allowed = ['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
      if (body.status && allowed.includes(body.status)) {
        orders[idx].status = body.status;
        orders[idx].history = orders[idx].history || [];
        orders[idx].history.push({
          at: new Date().toISOString(),
          status: body.status,
          note: body.note || ('Status changed to ' + body.status)
        });
      }
      if (body.courier) orders[idx].courier = body.courier;
      if (body.trackingId) orders[idx].trackingId = body.trackingId;
      if (typeof body.paid === 'boolean') {
        orders[idx].paid = body.paid;
        orders[idx].paymentStatus = body.paid ? 'paid' : orders[idx].paymentStatus;
      }
      writeJSON(ORDERS_FILE, orders);
      return send(res, 200, { ok: true, order: orders[idx] });
    } catch (e) {
      return send(res, 500, { error: 'Server error' });
    }
  }

  // Single order (admin full)
  if (pathname.match(/^\/api\/admin\/orders\/[A-Z0-9]+$/i) && req.method === 'GET') {
    if (!requireAdmin(req, res)) return;
    const no = pathname.split('/').pop();
    const orders = readJSON(ORDERS_FILE, []);
    const o = orders.find(x => x.no.toLowerCase() === no.toLowerCase());
    if (!o) return send(res, 404, { error: 'Order not found' });
    return send(res, 200, o);
  }

  // ========== Inventory / Products (admin) ==========
  // List products with stock
  if (pathname === '/api/admin/products' && req.method === 'GET') {
    if (!requireAdmin(req, res)) return;
    const products = readJSON(PRODUCTS_FILE, []);
    const low = products.filter(p => typeof p.stock === 'number' && p.stock <= (p.lowStock || 5));
    const out = products.filter(p => typeof p.stock === 'number' && p.stock <= 0);
    return send(res, 200, {
      products,
      summary: {
        total: products.length,
        lowStock: low.length,
        outOfStock: out.length,
        totalUnits: products.reduce((s, p) => s + (Number(p.stock) || 0), 0)
      }
    });
  }

  // Update product (stock, price, etc.)
  if (pathname.match(/^\/api\/admin\/products\/[a-z0-9-]+$/i) && (req.method === 'PATCH' || req.method === 'PUT')) {
    if (!requireAdmin(req, res)) return;
    try {
      const id = pathname.split('/').pop();
      const body = await parseBody(req);
      const products = readJSON(PRODUCTS_FILE, []);
      const idx = products.findIndex(p => p.id === id);
      if (idx === -1) return send(res, 404, { error: 'Product not found' });

      if (typeof body.stock === 'number' && body.stock >= 0) products[idx].stock = Math.floor(body.stock);
      if (typeof body.lowStock === 'number' && body.lowStock >= 0) products[idx].lowStock = Math.floor(body.lowStock);
      if (typeof body.price === 'number' && body.price > 0) products[idx].price = body.price;
      if (body.sale === null || (typeof body.sale === 'number' && body.sale >= 0)) products[idx].sale = body.sale;
      if (body.name) products[idx].name = String(body.name).trim();
      if (body.sku) products[idx].sku = String(body.sku).trim();

      writeJSON(PRODUCTS_FILE, products);
      return send(res, 200, { ok: true, product: products[idx] });
    } catch (e) {
      return send(res, 500, { error: 'Server error' });
    }
  }

  // Adjust stock by delta (e.g. +10 or -3)
  if (pathname.match(/^\/api\/admin\/products\/[a-z0-9-]+\/stock$/i) && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    try {
      const id = pathname.split('/')[4];
      const body = await parseBody(req);
      const delta = Number(body.delta);
      if (!Number.isFinite(delta)) return send(res, 400, { error: 'delta required' });
      const products = readJSON(PRODUCTS_FILE, []);
      const idx = products.findIndex(p => p.id === id);
      if (idx === -1) return send(res, 404, { error: 'Product not found' });
      products[idx].stock = Math.max(0, (Number(products[idx].stock) || 0) + Math.floor(delta));
      writeJSON(PRODUCTS_FILE, products);
      return send(res, 200, { ok: true, product: products[idx] });
    } catch (e) {
      return send(res, 500, { error: 'Server error' });
    }
  }

  // ========== Settings: Pixels & SEO (WordPress-style) ==========
  function defaultSettings() {
    return {
      tracking: {
        fbPixelIds: [], ga4: '', gtm: '', tiktok: '', currency: 'BDT',
        events: { ViewContent: true, AddToCart: true, InitiateCheckout: true, Purchase: true, Search: true }
      },
      seo: {
        siteName: 'Velora',
        siteUrl: 'https://YOUR-USERNAME.github.io/YOUR-REPO',
        defaultTitle: "Velora — Men's Shirts",
        defaultDescription: "Premium men's shirts — oxford, formal, linen, denim and printed. Free delivery over ৳3,000.",
        defaultOgImage: 'assets/img/og.png',
        twitterHandle: '',
        pages: {},
        robots: "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /cart.html\nDisallow: /checkout.html\n\nSitemap: https://YOUR-USERNAME.github.io/YOUR-REPO/sitemap.xml",
        redirects: []
      },
      updatedAt: null
    };
  }
  function getSettings() {
    const s = readJSON(SETTINGS_FILE, null);
    if (!s) { const d = defaultSettings(); writeJSON(SETTINGS_FILE, d); return d; }
    return s;
  }

  // Public tracking config (storefront)
  if (pathname === '/api/settings/tracking' && req.method === 'GET') {
    return send(res, 200, getSettings().tracking || defaultSettings().tracking);
  }
  // Public SEO config
  if (pathname === '/api/settings/seo' && req.method === 'GET') {
    return send(res, 200, getSettings().seo || defaultSettings().seo);
  }
  // Admin full settings
  if (pathname === '/api/admin/settings' && req.method === 'GET') {
    if (!requireAdmin(req, res)) return;
    return send(res, 200, getSettings());
  }
  // Save tracking / pixels
  if (pathname === '/api/admin/settings/tracking' && (req.method === 'PUT' || req.method === 'POST')) {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await parseBody(req);
      const s = getSettings();
      const ids = Array.isArray(body.fbPixelIds)
        ? body.fbPixelIds.map(String).map(x => x.trim()).filter(Boolean)
        : (typeof body.fbPixelIds === 'string'
            ? body.fbPixelIds.split(/[\s,]+/).map(x => x.trim()).filter(Boolean)
            : (s.tracking && s.tracking.fbPixelIds) || []);
      s.tracking = {
        fbPixelIds: ids,
        ga4: String(body.ga4 || '').trim(),
        gtm: String(body.gtm || '').trim(),
        tiktok: String(body.tiktok || '').trim(),
        currency: body.currency || 'BDT',
        events: Object.assign({}, (s.tracking && s.tracking.events) || {}, body.events || {})
      };
      s.updatedAt = new Date().toISOString();
      writeJSON(SETTINGS_FILE, s);
      const js = 'window.VELORA_TRACKING = ' + JSON.stringify(s.tracking, null, 2) + ';\n';
      fs.writeFileSync(path.join(ROOT, 'assets/js/tracking-config.js'), js, 'utf8');
      return send(res, 200, { ok: true, tracking: s.tracking });
    } catch (e) {
      console.error(e);
      return send(res, 500, { error: 'Server error' });
    }
  }
  // Save SEO
  if (pathname === '/api/admin/settings/seo' && (req.method === 'PUT' || req.method === 'POST')) {
    if (!requireAdmin(req, res)) return;
    try {
      const body = await parseBody(req);
      const s = getSettings();
      const prev = s.seo || defaultSettings().seo;
      s.seo = {
        siteName: body.siteName != null ? String(body.siteName).trim() : prev.siteName,
        siteUrl: body.siteUrl != null ? String(body.siteUrl).trim().replace(/\/$/, '') : prev.siteUrl,
        defaultTitle: body.defaultTitle != null ? String(body.defaultTitle).trim() : prev.defaultTitle,
        defaultDescription: body.defaultDescription != null ? String(body.defaultDescription).trim() : prev.defaultDescription,
        defaultOgImage: body.defaultOgImage != null ? String(body.defaultOgImage).trim() : prev.defaultOgImage,
        twitterHandle: body.twitterHandle != null ? String(body.twitterHandle).trim() : prev.twitterHandle,
        robots: body.robots != null ? String(body.robots) : prev.robots,
        pages: body.pages && typeof body.pages === 'object' ? body.pages : (prev.pages || {}),
        redirects: Array.isArray(body.redirects) ? body.redirects : (prev.redirects || [])
      };
      s.updatedAt = new Date().toISOString();
      writeJSON(SETTINGS_FILE, s);
      if (s.seo.robots) fs.writeFileSync(path.join(ROOT, 'robots.txt'), s.seo.robots, 'utf8');
      return send(res, 200, { ok: true, seo: s.seo });
    } catch (e) {
      console.error(e);
      return send(res, 500, { error: 'Server error' });
    }
  }

  return send(res, 404, { error: 'Not found' });
}


// ---------- static ----------
function serveStatic(req, res, pathname) {

  let filePath = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(ROOT)) return send(res, 403, 'Forbidden', 'text/plain');
  if (!path.extname(filePath) && !fs.existsSync(filePath)) filePath += '.html';
  fs.readFile(filePath, (err, data) => {
    if (err) {
      const notFound = path.join(ROOT, '404.html');
      fs.readFile(notFound, (e2, d2) => {
        if (e2) return send(res, 404, 'Not found', 'text/plain');
        send(res, 404, d2, 'text/html; charset=utf-8');
      });
      return;
    }
    send(res, 200, data, mime(path.extname(filePath).toLowerCase()));
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(u.pathname);
    if (pathname.startsWith('/api/')) return handleApi(req, res, pathname);
    serveStatic(req, res, pathname);
  } catch (e) {
    console.error(e);
    send(res, 500, 'Internal Server Error', 'text/plain');
  }
});

server.listen(PORT, () => {
  console.log(`\n  Velora running → http://localhost:${PORT}`);
  console.log(`  Admin token   → ${ADMIN_TOKEN}`);
  console.log(`  Admin login   → user: admin  /  pass: velora2026`);
  console.log(`  Orders file   → ${ORDERS_FILE}\n`);
});
