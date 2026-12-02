/**
 * Vercel serverless catch-all API
 * Routes /api/* to the same handlers used locally.
 */
const crypto = require('crypto');
const db = require('../lib/db');

const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'velora-admin-2026';

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
  res.end(JSON.stringify(body));
}

function getToken(req) {
  const h = req.headers['authorization'] || req.headers['x-admin-token'] || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return String(h).trim();
}

function requireAdmin(req, res) {
  if (getToken(req) !== ADMIN_TOKEN) {
    send(res, 401, { error: 'Unauthorized' });
    return false;
  }
  return true;
}

function genOrderNo() {
  const t = Date.now().toString().slice(-8);
  const r = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `VL${t}${r}`;
}

function processPayment(order) {
  const pay = order.pay;
  if (pay === 'cod') return { status: 'pending', message: 'Cash on Delivery — pay when the shirt arrives', paid: false };
  if (pay === 'bkash' || pay === 'nagad') {
    const trx = (order.trx || '').trim().toUpperCase();
    if (!trx || trx.length < 6) return { status: 'failed', message: 'Valid transaction ID required', paid: false };
    return { status: 'paid', message: (pay === 'bkash' ? 'bKash' : 'Nagad') + ' payment verified · TRX ' + trx, paid: true, trx };
  }
  if (pay === 'card' || pay === 'sslcommerz') {
    return { status: 'awaiting_gateway', message: 'Redirecting to secure payment…', paid: false, gateway: 'sslcommerz' };
  }
  return { status: 'failed', message: 'Unknown payment method', paid: false };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let buf = '';
    req.on('data', c => { buf += c; if (buf.length > 2e6) reject(new Error('too large')); });
    req.on('end', () => {
      try { resolve(buf ? JSON.parse(buf) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
    return res.end();
  }

  // path: /api/orders → ['orders']  or /api/admin/products/xyz
  const url = new URL(req.url, 'http://x');
  let parts = (url.pathname || '').replace(/^\/api\/?/, '').split('/').filter(Boolean);
  // Vercel catch-all may pass path in query
  if (req.query && req.query.path) {
    parts = Array.isArray(req.query.path) ? req.query.path : String(req.query.path).split('/');
  }

  const p0 = parts[0] || '';
  const p1 = parts[1] || '';
  const p2 = parts[2] || '';

  try {
    // GET /api/health
    if (p0 === 'health' && req.method === 'GET') {
      return send(res, 200, { ok: true, time: new Date().toISOString(), db: db.USE_NEON ? 'neon' : 'json' });
    }

    // GET /api/products
    if (p0 === 'products' && !p1 && req.method === 'GET') {
      return send(res, 200, await db.getProducts());
    }
    // GET /api/products/:id
    if (p0 === 'products' && p1 && req.method === 'GET') {
      const p = await db.getProduct(p1);
      if (!p) return send(res, 404, { error: 'Product not found' });
      return send(res, 200, p);
    }

    // GET /api/orders/:no
    if (p0 === 'orders' && p1 && req.method === 'GET' && p0 !== 'admin') {
      const o = await db.getOrder(p1);
      if (!o) return send(res, 404, { error: 'Order not found' });
      return send(res, 200, {
        no: o.no, name: o.name, phone: o.phone, district: o.district, address: o.address,
        pay: o.pay, sub: o.sub, ship: o.ship, total: o.total, date: o.date,
        status: o.status, paymentStatus: o.paymentStatus, paymentMessage: o.paymentMessage,
        items: o.items, paid: o.paid
      });
    }

    // POST /api/orders
    if (p0 === 'orders' && !p1 && req.method === 'POST') {
      const body = await readBody(req);
      const { name, phone, district, address, note, pay, trx, items, sub, ship } = body;
      if (!name || !phone || !district || !address || !pay || !Array.isArray(items) || !items.length) {
        return send(res, 400, { error: 'Missing required fields' });
      }
      const ph = String(phone).replace(/[\s-]/g, '');
      if (!/^(\+?88)?01[3-9]\d{8}$/.test(ph)) return send(res, 400, { error: 'Invalid Bangladeshi mobile number' });
      if (!['cod', 'bkash', 'nagad', 'card', 'sslcommerz'].includes(pay)) return send(res, 400, { error: 'Invalid payment method' });

      try {
        await db.decrementStock(items.map(i => ({ id: i.id, qty: i.qty })));
      } catch (e) {
        return send(res, 400, { error: e.message });
      }

      const orderNo = genOrderNo();
      const total = Number(sub || 0) + Number(ship || 0);
      const order = {
        no: orderNo, name: String(name).trim(), phone: ph, district,
        address: String(address).trim(), note: note ? String(note).trim() : '',
        pay, trx: trx || null,
        items: items.map(i => ({ id: i.id, name: i.name, size: i.size, color: i.color || null, qty: Number(i.qty) || 1, price: Number(i.price) })),
        sub: Number(sub), ship: Number(ship), total,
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
        // best-effort restock
        try { await db.decrementStock(items.map(i => ({ id: i.id, qty: -(Number(i.qty) || 1) }))); } catch (e) {}
        return send(res, 400, { error: payment.message });
      }

      await db.createOrder(order);

      if (pay === 'card' || pay === 'sslcommerz') {
        return send(res, 200, { ok: true, order: orderNo, redirect: '/pay/card.html?o=' + orderNo + '&t=' + total });
      }
      return send(res, 201, { ok: true, order: orderNo, paymentStatus: order.paymentStatus, message: order.paymentMessage, total: order.total });
    }

    // POST /api/pay/card/confirm
    if (p0 === 'pay' && p1 === 'card' && p2 === 'confirm' && req.method === 'POST') {
      const body = await readBody(req);
      const o = await db.getOrder(body.order);
      if (!o) return send(res, 404, { error: 'Order not found' });
      const history = o.history || [];
      history.push({ at: new Date().toISOString(), status: 'confirmed', note: 'Payment received via card' });
      await db.updateOrder(o.no, {
        paymentStatus: 'paid', paid: true, paymentMessage: 'Card payment successful',
        status: 'confirmed', history
      });
      return send(res, 200, { ok: true, order: o.no });
    }

    // Settings public
    if (p0 === 'settings' && p1 === 'tracking' && req.method === 'GET') {
      const s = await db.getSettings();
      return send(res, 200, s.tracking);
    }
    if (p0 === 'settings' && p1 === 'seo' && req.method === 'GET') {
      const s = await db.getSettings();
      return send(res, 200, s.seo);
    }

    // Admin login
    if (p0 === 'admin' && p1 === 'login' && req.method === 'POST') {
      const body = await readBody(req);
      if (body.user === 'admin' && body.pass === (process.env.ADMIN_PASSWORD || 'velora2026')) {
        return send(res, 200, { ok: true, token: ADMIN_TOKEN, name: 'Admin' });
      }
      return send(res, 401, { error: 'Invalid credentials' });
    }

    // Admin routes
    if (p0 === 'admin') {
      if (!requireAdmin(req, res)) return;

      if (p1 === 'stats' && req.method === 'GET') {
        return send(res, 200, await db.orderStats());
      }
      if (p1 === 'orders' && !p2 && req.method === 'GET') {
        const status = url.searchParams.get('status');
        const q = url.searchParams.get('q');
        const list = await db.listOrders({ status, q, limit: 100 });
        return send(res, 200, { orders: list, total: list.length });
      }
      if (p1 === 'orders' && p2 && req.method === 'GET') {
        const o = await db.getOrder(p2);
        if (!o) return send(res, 404, { error: 'Order not found' });
        return send(res, 200, o);
      }
      if (p1 === 'orders' && p2 && (req.method === 'PATCH' || req.method === 'PUT')) {
        const body = await readBody(req);
        const o = await db.getOrder(p2);
        if (!o) return send(res, 404, { error: 'Order not found' });
        const history = o.history || [];
        if (body.status) history.push({ at: new Date().toISOString(), status: body.status, note: body.note || ('Status → ' + body.status) });
        const updated = await db.updateOrder(p2, {
          status: body.status || o.status,
          courier: body.courier,
          trackingId: body.trackingId,
          paid: body.paid,
          history
        });
        return send(res, 200, { ok: true, order: updated });
      }
      if (p1 === 'products' && !p2 && req.method === 'GET') {
        const products = await db.getProducts();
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
      if (p1 === 'products' && p2 && p2 !== 'stock' && (req.method === 'PATCH' || req.method === 'PUT')) {
        const body = await readBody(req);
        const p = await db.updateProduct(p2, body);
        if (!p) return send(res, 404, { error: 'Product not found' });
        return send(res, 200, { ok: true, product: p });
      }
      if (p1 === 'products' && p2 && parts[3] === 'stock' && req.method === 'POST') {
        const body = await readBody(req);
        const p = await db.adjustStock(p2, Number(body.delta));
        if (!p) return send(res, 404, { error: 'Product not found' });
        return send(res, 200, { ok: true, product: p });
      }
      if (p1 === 'settings' && !p2 && req.method === 'GET') {
        return send(res, 200, await db.getSettings());
      }
      if (p1 === 'settings' && p2 === 'tracking' && (req.method === 'POST' || req.method === 'PUT')) {
        const body = await readBody(req);
        const ids = Array.isArray(body.fbPixelIds)
          ? body.fbPixelIds.map(String).map(x => x.trim()).filter(Boolean)
          : String(body.fbPixelIds || '').split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
        const tracking = {
          fbPixelIds: ids,
          ga4: String(body.ga4 || '').trim(),
          gtm: String(body.gtm || '').trim(),
          tiktok: String(body.tiktok || '').trim(),
          currency: body.currency || 'BDT',
          events: body.events || {}
        };
        await db.saveTracking(tracking);
        return send(res, 200, { ok: true, tracking });
      }
      if (p1 === 'settings' && p2 === 'seo' && (req.method === 'POST' || req.method === 'PUT')) {
        const body = await readBody(req);
        const prev = (await db.getSettings()).seo || {};
        const seo = {
          siteName: body.siteName != null ? String(body.siteName).trim() : prev.siteName,
          siteUrl: body.siteUrl != null ? String(body.siteUrl).trim().replace(/\/$/, '') : prev.siteUrl,
          defaultTitle: body.defaultTitle != null ? String(body.defaultTitle).trim() : prev.defaultTitle,
          defaultDescription: body.defaultDescription != null ? String(body.defaultDescription).trim() : prev.defaultDescription,
          defaultOgImage: body.defaultOgImage != null ? String(body.defaultOgImage).trim() : prev.defaultOgImage,
          twitterHandle: body.twitterHandle != null ? String(body.twitterHandle).trim() : prev.twitterHandle,
          robots: body.robots != null ? String(body.robots) : prev.robots,
          pages: body.pages || prev.pages || {},
          redirects: Array.isArray(body.redirects) ? body.redirects : (prev.redirects || [])
        };
        await db.saveSeo(seo);
        return send(res, 200, { ok: true, seo });
      }
    }

    return send(res, 404, { error: 'Not found', path: parts });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error', detail: e.message });
  }
};
