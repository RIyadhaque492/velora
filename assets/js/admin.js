/* Velora admin — UI behaviour only. Nothing is saved yet (backend comes later). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var val = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
  var slugify = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); };
  var strip = function (h) { var d = document.createElement('div'); d.innerHTML = h; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };

  /* toast */
  var tEl, tT;
  function toast(m) {
    if (!tEl) { tEl = document.createElement('div'); tEl.className = 'toast'; tEl.setAttribute('role', 'status'); document.body.appendChild(tEl); }
    tEl.textContent = m; tEl.classList.add('show'); clearTimeout(tT); tT = setTimeout(function () { tEl.classList.remove('show'); }, 2600);
  }
  $$('[data-toast]').forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); toast(b.getAttribute('data-toast')); }); });
  $$('form[data-demo]').forEach(function (f) { f.addEventListener('submit', function (e) { e.preventDefault(); toast(f.getAttribute('data-demo') || 'Saved (demo — nothing is stored yet)'); }); });

  /* sidebar */
  var side = $('#side'), scrim = $('.scrim');
  $$('[data-menu]').forEach(function (b) { b.addEventListener('click', function () { var o = !side.classList.contains('open'); side.classList.toggle('open', o); scrim.classList.toggle('open', o); }); });
  if (scrim) scrim.addEventListener('click', function () { side.classList.remove('open'); scrim.classList.remove('open'); });

  /* tabs */
  $$('[data-tabs]').forEach(function (wrap) {
    var btns = $$('[data-tab]', wrap), panes = $$('[data-pane]', wrap.parentNode);
    var show = function (id) {
      btns.forEach(function (b) { b.classList.toggle('on', b.dataset.tab === id); b.setAttribute('aria-selected', b.dataset.tab === id); });
      panes.forEach(function (p) { p.hidden = p.dataset.pane !== id; });
    };
    btns.forEach(function (b) { b.addEventListener('click', function () { show(b.dataset.tab); if (history.replaceState) history.replaceState(null, '', '#' + b.dataset.tab); }); });
    var h = location.hash.slice(1); show(btns.some(function (b) { return b.dataset.tab === h; }) ? h : btns[0].dataset.tab);
  });

  /* modals */
  $$('[data-open]').forEach(function (b) { b.addEventListener('click', function () { var m = document.getElementById(b.dataset.open); if (m) m.classList.add('open'); }); });
  $$('.modal').forEach(function (m) { m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('[data-close]')) m.classList.remove('open'); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { $$('.modal.open').forEach(function (m) { m.classList.remove('open'); }); side && side.classList.remove('open'); scrim && scrim.classList.remove('open'); } });

  /* copy */
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = document.querySelector(b.dataset.copy); if (!t) return;
      var txt = t.textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast('Copied to clipboard'); }, function () { toast('Select the text and press Ctrl+C'); });
    });
  });
  $$('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });

  /* counters */
  $$('.counter[data-count]').forEach(function (c) {
    var i = document.getElementById(c.dataset.count), max = +c.dataset.max; if (!i) return;
    var u = function () { var n = i.value.length; c.textContent = n + ' / ' + max; c.className = 'counter ' + (n === 0 ? '' : n > max ? 'over' : n < max * 0.5 ? 'low' : 'ok'); };
    i.addEventListener('input', u); u();
  });

  /* table: search + status tabs + select-all */
  $$('[data-table]').forEach(function (root) {
    var rows = $$('tbody tr', root), q = $('[data-search-rows]', root), st = $$('[data-status-btn]', root), cur = 'all';
    var sel = $$('[data-filter-select]', root);
    var run = function () {
      var term = q ? q.value.trim().toLowerCase() : '';
      var n = 0;
      rows.forEach(function (r) {
        var ok = (cur === 'all' || r.dataset.status === cur) && (!term || r.textContent.toLowerCase().indexOf(term) > -1) &&
          sel.every(function (s) { return !s.value || r.dataset[s.dataset.filterSelect] === s.value; });
        r.hidden = !ok; if (ok) n++;
      });
      var c = $('[data-count-rows]', root); if (c) c.textContent = n;
      var em = $('[data-empty]', root); if (em) em.hidden = n > 0;
    };
    if (q) q.addEventListener('input', run);
    sel.forEach(function (s) { s.addEventListener('change', run); });
    st.forEach(function (b) { b.addEventListener('click', function () { cur = b.dataset.statusBtn; st.forEach(function (x) { x.classList.toggle('on', x === b); }); run(); }); });
    var all = $('[data-check-all]', root), bulk = $('.bulk', root);
    var upd = function () { var n = $$('tbody input[type=checkbox]:checked', root).length; if (bulk) { bulk.classList.toggle('show', n > 0); $('b', bulk).textContent = n + ' selected'; } };
    if (all) all.addEventListener('change', function () { $$('tbody tr:not([hidden]) input[type=checkbox]', root).forEach(function (c) { c.checked = all.checked; }); upd(); });
    root.addEventListener('change', function (e) { if (e.target.matches('tbody input[type=checkbox]')) upd(); });
  });

  /* image upload with previews */
  $$('[data-drop]').forEach(function (zone) {
    var input = $('input[type=file]', zone), list = document.getElementById(zone.dataset.drop), files = [];
    var draw = function () {
      list.innerHTML = '';
      files.forEach(function (f, i) {
        var url = URL.createObjectURL(f), d = document.createElement('div'); d.className = 'preview';
        d.innerHTML = '<img alt=""><button type="button" class="x" aria-label="Remove image">×</button>' + (i === 0 ? '<span class="main">Main</span>' : '');
        d.firstChild.src = url; d.querySelector('.x').addEventListener('click', function () { files.splice(i, 1); draw(); });
        list.appendChild(d);
      });
    };
    var add = function (fl) { Array.prototype.forEach.call(fl, function (f) { if (/^image\//.test(f.type) && f.size < 8 * 1048576) files.push(f); else toast('Only images under 8 MB are allowed'); }); draw(); };
    input.addEventListener('change', function () { add(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove('over'); }); });
    zone.addEventListener('drop', function (e) { add(e.dataTransfer.files); });
    $$('.preview .x', list).forEach(function (x) { x.addEventListener('click', function () { x.parentNode.remove(); }); });
  });

  /* tag input (colours) */
  $$('[data-tagbox]').forEach(function (box) {
    var list = $('.tags', box), inp = $('input', box);
    var mk = function (t) { var s = document.createElement('span'); s.innerHTML = '<em style="font-style:normal"></em><button type="button" aria-label="Remove">×</button>'; s.firstChild.textContent = t; s.lastChild.addEventListener('click', function () { s.remove(); }); list.appendChild(s); };
    inp.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ',') && inp.value.trim()) { e.preventDefault(); mk(inp.value.trim().replace(/,$/, '')); inp.value = ''; } });
    $$('.tags button', box).forEach(function (b) { b.addEventListener('click', function () { b.parentNode.remove(); }); });
  });

  /* rich editor */
  $$('[data-rte]').forEach(function (r) {
    $$('[data-cmd]', r).forEach(function (b) {
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () {
        var v = b.dataset.val || null; if (b.dataset.cmd === 'createLink') { v = prompt('Link address (https://…)'); if (!v) return; }
        if (b.dataset.cmd === 'formatBlock' && v) v = '<' + v + '>';
        $('.rte-area', r).focus(); document.execCommand(b.dataset.cmd, false, v);
      });
    });
  });

  /* SEO box */
  var seo = $('[data-seo]');
  if (seo) {
    var tpl = seo.dataset.template || '%title% | %sitename%', site = seo.dataset.site || '', sname = seo.dataset.sitename || '';
    var title = function () { return val('p-name'); }, slug = function () { return val('p-slug') || slugify(title()); };
    var full = function () { return val('seo-title') || (title() ? tpl.replace('%title%', title()).replace('%sitename%', sname) : sname); };
    var desc = function () { return val('seo-desc') || strip((document.getElementById('p-desc') || {}).innerHTML || val('p-short')).slice(0, 155); };
    var upd = function () {
      $('[data-serp-title]', seo).textContent = full();
      $('[data-serp-desc]', seo).textContent = desc() || 'No description yet — Google will choose text from the page.';
      $('[data-serp-url]', seo).textContent = site.replace(/^https?:\/\//, '') + ' › ' + slug();
      var kw = val('seo-kw').toLowerCase(), items = [], add = function (s, m) { items.push([s, m]); };
      var rd = val('seo-desc'), tl = full().length;
      if (!kw) add('bad', 'Set a focus keyword — the phrase you want this page to rank for.');
      else {
        add(full().toLowerCase().indexOf(kw) > -1 ? 'ok' : 'bad', 'Focus keyword appears in the SEO title.');
        add(rd.toLowerCase().indexOf(kw) > -1 ? 'ok' : 'bad', 'Focus keyword appears in the meta description.');
        add(slug().indexOf(slugify(kw)) > -1 ? 'ok' : 'mid', 'Focus keyword appears in the URL slug.');
      }
      add(tl >= 30 && tl <= 60 ? 'ok' : 'mid', 'SEO title is ' + tl + ' characters (aim for 30–60).');
      add(!rd ? 'bad' : rd.length >= 120 && rd.length <= 160 ? 'ok' : 'mid', !rd ? 'No meta description written yet.' : 'Meta description is ' + rd.length + ' characters (aim for 120–160).');
      var imgs = $$('[data-has-image]').length ? 1 : 0; add(imgs ? 'ok' : 'mid', imgs ? 'Page has an image for social sharing.' : 'Add an image for social sharing.');
      var ul = $('[data-checks]', seo); ul.innerHTML = '';
      items.forEach(function (i) { var li = document.createElement('li'); li.className = i[0]; li.innerHTML = '<i></i><span></span>'; li.lastChild.textContent = i[1]; ul.appendChild(li); });
      var n = items.filter(function (i) { return i[0] === 'ok'; }).length, sc = $('[data-score]', seo), p = n / items.length;
      sc.textContent = n + '/' + items.length; sc.className = 'score ' + (p >= 0.8 ? 'ok' : p >= 0.5 ? 'mid' : 'bad');
    };
    $$('input,textarea,select', document).forEach(function (e) { e.addEventListener('input', upd); });
    $$('.rte-area').forEach(function (e) { e.addEventListener('input', upd); });
    $$('[data-serp-mode]', seo).forEach(function (b) { b.addEventListener('click', function () { $('.serp', seo).classList.toggle('mobile', b.dataset.serpMode === 'mobile'); $$('[data-serp-mode]', seo).forEach(function (x) { x.classList.toggle('btn-primary', x === b); }); }); });
    var sn = $('#p-name'), sl = $('#p-slug');
    if (sn && sl && !sl.value) sn.addEventListener('input', function () { sl.placeholder = slugify(sn.value); });
    upd();
  }
  /* simple SERP (global SEO page) */
  var gs = $('[data-gserp]');
  if (gs) {
    var gu = function () {
      $('[data-serp-title]', gs).textContent = val('g-title') || 'Your homepage title';
      $('[data-serp-desc]', gs).textContent = val('g-desc') || 'Your homepage description appears here.';
    };
    ['g-title', 'g-desc'].forEach(function (id) { var e = document.getElementById(id); if (e) e.addEventListener('input', gu); }); gu();
  }

  /* live tracking-config generator (pixels page) */
  var gen = $('#genConfig');
  if (gen) {
    var ids = function (id) { return val(id).split(/\s*,\s*/).filter(Boolean).map(function (x) { return "'" + x.replace(/[^0-9]/g, '') + "'"; }).join(', '); };
    var evs = function () { var o = {}; $$('[data-ev]').forEach(function (c) { o[c.dataset.ev] = c.checked; }); return o; };
    var render = function () {
      var e = evs();
      gen.textContent = "window.VELORA_TRACKING = {\n  fbPixelIds: [" + ids('t-fb') + "],\n  ga4: '" + val('t-ga') + "',\n  gtm: '" + val('t-gtm') + "',\n  tiktok: '" + val('t-tt') + "',\n  currency: 'BDT',\n  events: { " + Object.keys(e).map(function (k) { return k + ': ' + e[k]; }).join(', ') + " }\n};";
      [['t-fb', 'st-fb'], ['t-ga', 'st-ga'], ['t-gtm', 'st-gtm'], ['t-tt', 'st-tt']].forEach(function (p) {
        var b = document.getElementById(p[1]); if (!b) return; var on = !!val(p[0]);
        b.className = 'badge ' + (on ? 'b-ok' : 'b-mute'); b.textContent = on ? 'Connected' : 'Not connected';
      });
    };
    $$('input', document).forEach(function (i) { i.addEventListener('input', render); i.addEventListener('change', render); }); render();
  }

  /* dashboard chart (inline SVG, no library) */
  var ch = $('[data-chart]');
  if (ch) {
    var d = JSON.parse(ch.dataset.chart), W = 700, H = 240, pad = { l: 44, r: 12, t: 12, b: 28 }, max = Math.max.apply(null, d.map(function (x) { return x[1]; })) * 1.15;
    var bw = (W - pad.l - pad.r) / d.length, svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="Sales for the last 14 days" preserveAspectRatio="none">';
    for (var g = 0; g <= 4; g++) { var y = pad.t + (H - pad.t - pad.b) * g / 4; svg += '<line x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y + '" y2="' + y + '" stroke="#e3e6ec"/><text x="' + (pad.l - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#6a7183">' + Math.round(max * (1 - g / 4) / 1000) + 'k</text>'; }
    d.forEach(function (x, i) { var h = (H - pad.t - pad.b) * x[1] / max, bx = pad.l + i * bw + bw * 0.2; svg += '<rect x="' + bx + '" y="' + (H - pad.b - h) + '" width="' + bw * 0.6 + '" height="' + h + '" rx="4" fill="' + (i === d.length - 1 ? '#b4532a' : '#1b2a4a') + '"><title>' + x[0] + ': ৳' + x[1].toLocaleString() + '</title></rect><text x="' + (bx + bw * 0.3) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10.5" fill="#6a7183">' + x[0] + '</text>'; });
    ch.innerHTML = svg + '</svg>';
  }

  /* tracking modal sample */
  $$('[data-track-open]').forEach(function (b) {
    b.addEventListener('click', function () { var m = document.getElementById('trackModal'); if (m) { $('[data-tm-no]', m).textContent = b.dataset.trackOpen; m.classList.add('open'); } });
  });

  /* ========== Live backend integration ========== */
  var API = '/api';
  function token() { return localStorage.getItem('velora_admin_token') || ''; }
  function authHeaders() {
    return { 'Content-Type': 'application/json', 'X-Admin-Token': token() };
  }
  function fmtMoney(n) { return '৳' + Number(n || 0).toLocaleString('en-US'); }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return iso; }
  }

  // Protect admin pages (except login)
  if (!location.pathname.endsWith('login.html') && !token()) {
    // Soft redirect only when API is available
    fetch(API + '/health').then(function (r) {
      if (r.ok) location.href = 'login.html';
    }).catch(function () {});
  }

  // Logout helper
  $$('[data-logout]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.preventDefault();
      localStorage.removeItem('velora_admin_token');
      localStorage.removeItem('velora_admin_name');
      location.href = 'login.html';
    });
  });

  // ---------- Dashboard live stats ----------
  var dashRoot = document.querySelector('[data-live-dashboard]');
  if (dashRoot || location.pathname.endsWith('dashboard.html')) {
    fetch(API + '/admin/stats', { headers: authHeaders() })
      .then(function (r) { if (r.status === 401) { location.href = 'login.html'; return null; } return r.json(); })
      .then(function (s) {
        if (!s) return;
        // Update common metric cards if present
        var map = {
          'total-orders': s.totalOrders,
          'today-orders': s.todayOrders,
          'pending': s.pending,
          'revenue': fmtMoney(s.revenue)
        };
        Object.keys(map).forEach(function (k) {
          var el = document.querySelector('[data-stat="' + k + '"]');
          if (el) el.textContent = map[k];
        });
        // Recent orders table
        var tbody = document.querySelector('[data-recent-orders]');
        if (tbody && s.recent) {
          tbody.innerHTML = s.recent.map(function (o) {
            return '<tr data-status="' + (o.status || '') + '">' +
              '<td><a href="order-view.html?o=' + o.no + '"><b>' + o.no + '</b></a></td>' +
              '<td>' + (o.name || '') + '</td>' +
              '<td>' + fmtMoney(o.total) + '</td>' +
              '<td><span class="badge">' + (o.status || o.paymentStatus || '') + '</span></td>' +
              '<td class="muted">' + fmtDate(o.date) + '</td></tr>';
          }).join('') || '<tr><td colspan="5" class="muted">No orders yet</td></tr>';
        }
      })
      .catch(function () { /* keep demo data if offline */ });
  }

  // ---------- Orders page live list ----------
  var ordersTable = document.querySelector('[data-live-orders]');
  if (ordersTable || location.pathname.endsWith('orders.html')) {
    function loadOrders(q, status) {
      var url = API + '/admin/orders?';
      if (status && status !== 'all') url += 'status=' + encodeURIComponent(status) + '&';
      if (q) url += 'q=' + encodeURIComponent(q);
      fetch(url, { headers: authHeaders() })
        .then(function (r) { if (r.status === 401) { location.href = 'login.html'; return null; } return r.json(); })
        .then(function (data) {
          if (!data) return;
          var tbody = document.querySelector('table tbody') || document.querySelector('[data-orders-body]');
          if (!tbody) return;
          // Clear existing demo rows
          tbody.innerHTML = '';
          if (!data.orders || !data.orders.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="muted" style="text-align:center;padding:40px">No orders found. Place one from the storefront.</td></tr>';
            return;
          }
          data.orders.forEach(function (o) {
            var tr = document.createElement('tr');
            tr.dataset.status = o.status || '';
            tr.innerHTML =
              '<td><input type="checkbox"></td>' +
              '<td><a href="order-view.html?o=' + encodeURIComponent(o.no) + '"><b>' + o.no + '</b></a></td>' +
              '<td>' + (o.name || '—') + '<div class="muted sm">' + (o.phone || '') + '</div></td>' +
              '<td>' + (o.items ? o.items.length + ' item(s)' : '—') + '</td>' +
              '<td>' + fmtMoney(o.total) + '</td>' +
              '<td><span class="badge">' + (o.pay || '') + '</span></td>' +
              '<td><span class="badge">' + (o.status || o.paymentStatus || '') + '</span></td>' +
              '<td class="muted">' + fmtDate(o.date) + '</td>';
            tbody.appendChild(tr);
          });
          var countEl = document.querySelector('[data-count-rows]');
          if (countEl) countEl.textContent = data.total || data.orders.length;
        })
        .catch(function (e) { console.warn('Orders load failed', e); });
    }
    loadOrders();
    // Re-bind search if present
    var search = document.querySelector('[data-search-rows]');
    if (search) {
      var t;
      search.addEventListener('input', function () {
        clearTimeout(t);
        t = setTimeout(function () { loadOrders(search.value.trim()); }, 300);
      });
    }
  }

  // ---------- Order detail page ----------
  if (location.pathname.endsWith('order-view.html')) {
    var params = new URLSearchParams(location.search);
    var ono = params.get('o');
    if (ono) {
      fetch(API + '/admin/orders/' + encodeURIComponent(ono), { headers: authHeaders() })
        .then(function (r) { if (r.status === 401) { location.href = 'login.html'; return null; } if (!r.ok) throw new Error('not found'); return r.json(); })
        .then(function (o) {
          if (!o) return;
          // Fill common fields if elements exist
          var set = function (sel, val) { var el = document.querySelector(sel); if (el) el.textContent = val; };
          set('[data-order-no]', o.no);
          set('[data-order-name]', o.name);
          set('[data-order-phone]', o.phone);
          set('[data-order-addr]', o.address + ', ' + o.district);
          set('[data-order-total]', fmtMoney(o.total));
          set('[data-order-status]', o.status);
          set('[data-order-pay]', o.pay + (o.trx ? ' · ' + o.trx : ''));
          // Status update buttons
          $$('[data-set-status]').forEach(function (b) {
            b.addEventListener('click', function () {
              var st = b.getAttribute('data-set-status');
              fetch(API + '/admin/orders/' + encodeURIComponent(o.no), {
                method: 'PATCH',
                headers: authHeaders(),
                body: JSON.stringify({ status: st })
              }).then(function (r) { return r.json(); }).then(function (res) {
                if (res.ok) { toast('Status updated to ' + st); location.reload(); }
                else toast(res.error || 'Update failed');
              });
            });
          });
        })
        .catch(function () { /* keep demo content */ });
    }
  }

  // ---------- Inventory / Products live ----------
  if (location.pathname.endsWith('products.html')) {
    function loadProducts() {
      fetch(API + '/admin/products', { headers: authHeaders() })
        .then(function (r) {
          if (r.status === 401) { location.href = 'login.html'; return null; }
          return r.json();
        })
        .then(function (data) {
          if (!data || !data.products) return;
          var tbody = document.querySelector('table tbody');
          if (!tbody) return;
          tbody.innerHTML = '';
          data.products.forEach(function (p) {
            var stock = typeof p.stock === 'number' ? p.stock : '—';
            var low = typeof p.lowStock === 'number' ? p.lowStock : 5;
            var badgeClass = stock === 0 ? 'b-danger' : (stock <= low ? 'b-warn' : 'b-ok');
            var badgeText = stock === 0 ? 'Out of stock' : (stock <= low ? 'Low' : 'In stock');
            var tr = document.createElement('tr');
            tr.innerHTML =
              '<td><input type="checkbox"></td>' +
              '<td><div style="display:flex;gap:10px;align-items:center">' +
                (p.img ? '<img src="../' + p.img + '" width="40" height="50" style="object-fit:cover;border-radius:6px" alt="">' : '') +
                '<div><b>' + (p.name || p.id) + '</b><div class="muted sm">' + (p.sku || '') + '</div></div></div></td>' +
              '<td>' + (p.col || '—') + '</td>' +
              '<td>' + fmtMoney(p.sale || p.price) + (p.sale ? ' <s class="muted">' + fmtMoney(p.price) + '</s>' : '') + '</td>' +
              '<td><span class="badge ' + badgeClass + '">' + badgeText + '</span> <b data-stock="' + p.id + '">' + stock + '</b></td>' +
              '<td class="actions">' +
                '<button class="btn btn-sm" data-adj="' + p.id + '" data-delta="-1" title="Remove 1">−</button> ' +
                '<button class="btn btn-sm" data-adj="' + p.id + '" data-delta="1" title="Add 1">+</button> ' +
                '<button class="btn btn-sm" data-adj="' + p.id + '" data-delta="10" title="Add 10">+10</button> ' +
                '<button class="btn btn-sm" data-set-stock="' + p.id + '" title="Set exact">Set</button>' +
              '</td>';
            tbody.appendChild(tr);
          });
          // Summary pills if present
          if (data.summary) {
            var s = data.summary;
            var set = function (sel, v) { var el = document.querySelector(sel); if (el) el.textContent = v; };
            set('[data-inv-total]', s.total);
            set('[data-inv-units]', s.totalUnits);
            set('[data-inv-low]', s.lowStock);
            set('[data-inv-out]', s.outOfStock);
            // Inject summary bar if page has no dedicated metrics
            if (!document.querySelector('[data-inv-total]')) {
              var bar = document.querySelector('.page-head') || document.querySelector('main .wrap') || document.querySelector('.content');
              if (bar && !document.getElementById('invSummary')) {
                var div = document.createElement('div');
                div.id = 'invSummary';
                div.style.cssText = 'display:flex;gap:16px;flex-wrap:wrap;margin:16px 0 20px';
                div.innerHTML =
                  '<div class="box" style="padding:12px 18px;min-width:120px"><div class="muted sm">Products</div><b style="font-size:22px">' + s.total + '</b></div>' +
                  '<div class="box" style="padding:12px 18px;min-width:120px"><div class="muted sm">Units in stock</div><b style="font-size:22px">' + s.totalUnits + '</b></div>' +
                  '<div class="box" style="padding:12px 18px;min-width:120px"><div class="muted sm">Low stock</div><b style="font-size:22px;color:#b45309">' + s.lowStock + '</b></div>' +
                  '<div class="box" style="padding:12px 18px;min-width:120px"><div class="muted sm">Out of stock</div><b style="font-size:22px;color:#b91c1c">' + s.outOfStock + '</b></div>';
                bar.appendChild(div);
              }
            }
          }
        })
        .catch(function (e) { console.warn('Products load failed', e); });
    }
    loadProducts();

    document.addEventListener('click', function (e) {
      var adj = e.target.closest('[data-adj]');
      if (adj) {
        var id = adj.getAttribute('data-adj');
        var delta = Number(adj.getAttribute('data-delta'));
        fetch(API + '/admin/products/' + encodeURIComponent(id) + '/stock', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ delta: delta })
        }).then(function (r) { return r.json(); }).then(function (res) {
          if (res.ok) {
            toast('Stock updated: ' + res.product.stock);
            var el = document.querySelector('[data-stock="' + id + '"]');
            if (el) el.textContent = res.product.stock;
            // refresh badge colour roughly
            loadProducts();
          } else toast(res.error || 'Failed');
        });
        return;
      }
      var setBtn = e.target.closest('[data-set-stock]');
      if (setBtn) {
        var id = setBtn.getAttribute('data-set-stock');
        var val = prompt('Set stock quantity for this product:', '20');
        if (val === null) return;
        var n = parseInt(val, 10);
        if (!Number.isFinite(n) || n < 0) { toast('Enter a valid number'); return; }
        fetch(API + '/admin/products/' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({ stock: n })
        }).then(function (r) { return r.json(); }).then(function (res) {
          if (res.ok) { toast('Stock set to ' + res.product.stock); loadProducts(); }
          else toast(res.error || 'Failed');
        });
      }
    });
  }
})();

  // ---------- Pixels & Tracking (WordPress-style) ----------
  if (location.pathname.endsWith('pixels.html')) {
    function fillTracking(t) {
      if (!t) return;
      var fb = document.getElementById('t-fb') || document.querySelector('[name=fb]') || document.querySelector('textarea[id*=fb], input[id*=fb]');
      var ga = document.getElementById('t-ga') || document.querySelector('[name=ga4]');
      var gtm = document.getElementById('t-gtm') || document.querySelector('[name=gtm]');
      var tt = document.getElementById('t-tt') || document.querySelector('[name=tiktok]');
      if (fb) fb.value = Array.isArray(t.fbPixelIds) ? t.fbPixelIds.join('\n') : (t.fbPixelIds || '');
      if (ga) ga.value = t.ga4 || '';
      if (gtm) gtm.value = t.gtm || '';
      if (tt) tt.value = t.tiktok || '';
      // event checkboxes
      if (t.events) {
        Object.keys(t.events).forEach(function (k) {
          var c = document.querySelector('[data-ev="' + k + '"]') || document.querySelector('input[name="' + k + '"]');
          if (c) c.checked = !!t.events[k];
        });
      }
      // status badges
      [['t-fb', 'st-fb', t.fbPixelIds && t.fbPixelIds.length], ['t-ga', 'st-ga', !!t.ga4], ['t-gtm', 'st-gtm', !!t.gtm], ['t-tt', 'st-tt', !!t.tiktok]].forEach(function (p) {
        var b = document.getElementById(p[1]);
        if (!b) return;
        b.className = 'badge ' + (p[2] ? 'b-ok' : 'b-mute');
        b.textContent = p[2] ? 'Connected' : 'Not connected';
      });
    }
    fetch(API + '/admin/settings', { headers: authHeaders() })
      .then(function (r) { if (r.status === 401) { location.href = 'login.html'; return null; } return r.json(); })
      .then(function (s) { if (s && s.tracking) fillTracking(s.tracking); })
      .catch(function () {});

    // Save button — intercept demo buttons
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var label = (btn.textContent || '').toLowerCase();
      if (label.indexOf('save') === -1 && !btn.hasAttribute('data-save-pixels')) return;
      e.preventDefault();
      e.stopPropagation();
      var fbEl = document.getElementById('t-fb') || document.querySelector('textarea');
      var gaEl = document.getElementById('t-ga');
      var gtmEl = document.getElementById('t-gtm');
      var ttEl = document.getElementById('t-tt');
      var events = {};
      $$('[data-ev]').forEach(function (c) { events[c.getAttribute('data-ev')] = c.checked; });
      var payload = {
        fbPixelIds: fbEl ? fbEl.value : '',
        ga4: gaEl ? gaEl.value : '',
        gtm: gtmEl ? gtmEl.value : '',
        tiktok: ttEl ? ttEl.value : '',
        events: events
      };
      btn.disabled = true;
      fetch(API + '/admin/settings/tracking', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload)
      }).then(function (r) { return r.json(); }).then(function (res) {
        btn.disabled = false;
        if (res.ok) {
          toast('Pixel settings saved — live on the storefront');
          fillTracking(res.tracking);
        } else toast(res.error || 'Save failed');
      }).catch(function () { btn.disabled = false; toast('Save failed'); });
    }, true);
  }

  // ---------- SEO settings ----------
  if (location.pathname.endsWith('seo.html')) {
    function fillSeo(seo) {
      if (!seo) return;
      // Map settings → actual form field IDs on seo.html
      var pairs = [
        ['g-title', seo.defaultTitle],
        ['g-desc', seo.defaultDescription],
        ['og1', seo.siteName],
        ['og2', seo.defaultTitle],
        ['og3', seo.defaultDescription],
        ['og4', seo.defaultOgImage],
        ['og5', seo.siteUrl],
        ['tf1', seo.defaultTitle],
        ['tf2', seo.defaultDescription],
        ['sc1', seo.siteName],
        ['sc2', seo.siteUrl]
      ];
      pairs.forEach(function (p) {
        var el = document.getElementById(p[0]);
        if (el && p[1] != null) el.value = p[1];
      });
      var rb = document.getElementById('rb');
      if (rb && seo.robots) rb.value = seo.robots;
      // page-specific if fields exist
      if (seo.pages) {
        Object.keys(seo.pages).forEach(function (slug) {
          var t = document.querySelector('[data-seo-title="' + slug + '"]');
          var d = document.querySelector('[data-seo-desc="' + slug + '"]');
          if (t) t.value = seo.pages[slug].title || '';
          if (d) d.value = seo.pages[slug].description || '';
        });
      }
    }
    fetch(API + '/admin/settings', { headers: authHeaders() })
      .then(function (r) { if (r.status === 401) { location.href = 'login.html'; return null; } return r.json(); })
      .then(function (s) { if (s && s.seo) fillSeo(s.seo); })
      .catch(function () {});

    document.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var label = (btn.textContent || '').toLowerCase();
      if (label.indexOf('save') === -1 && !btn.hasAttribute('data-save-seo')) return;
      // only act on SEO save buttons, not redirects etc. if clearly scoped
      e.preventDefault();
      e.stopPropagation();
      var payload = {
        siteName: (document.getElementById('og1') || document.getElementById('sc1') || {}).value,
        siteUrl: (document.getElementById('og5') || document.getElementById('sc2') || {}).value,
        defaultTitle: (document.getElementById('g-title') || document.getElementById('og2') || {}).value,
        defaultDescription: (document.getElementById('g-desc') || document.getElementById('og3') || {}).value,
        defaultOgImage: (document.getElementById('og4') || {}).value,
        robots: (document.getElementById('rb') || {}).value
      };
      // collect page overrides
      var pages = {};
      $$('[data-seo-title]').forEach(function (el) {
        var slug = el.getAttribute('data-seo-title');
        pages[slug] = pages[slug] || {};
        pages[slug].title = el.value;
      });
      $$('[data-seo-desc]').forEach(function (el) {
        var slug = el.getAttribute('data-seo-desc');
        pages[slug] = pages[slug] || {};
        pages[slug].description = el.value;
      });
      if (Object.keys(pages).length) payload.pages = pages;

      btn.disabled = true;
      fetch(API + '/admin/settings/seo', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload)
      }).then(function (r) { return r.json(); }).then(function (res) {
        btn.disabled = false;
        if (res.ok) toast('SEO settings saved');
        else toast(res.error || 'Save failed');
      }).catch(function () { btn.disabled = false; toast('Save failed'); });
    }, true);
  }
