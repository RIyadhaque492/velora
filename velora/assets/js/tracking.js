/*
 * Velora tracking
 * Loads config from /api/settings/tracking (Admin → Pixels & Tracking).
 * Falls back to window.VELORA_TRACKING for pure static hosts.
 */
(function () {
  'use strict';

  function applyConfig(C) {
    if (!C) return;
    window.VELORA_TRACKING = C;
    var d = document;
    function load(src, async) {
      var s = d.createElement('script');
      s.async = async !== false;
      s.src = src;
      d.head.appendChild(s);
    }
    var hasFb = C.fbPixelIds && C.fbPixelIds.length;
    if (!(hasFb || C.ga4 || C.gtm || C.tiktok)) return;

    if (C.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      load('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(C.gtm));
    }
    if (C.ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      gtag('js', new Date());
      gtag('config', C.ga4);
      load('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(C.ga4));
    }
    if (hasFb) {
      !(function (f, b, e, v, n, t, s) {
        if (f.fbq) return;
        n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
        if (!f._fbq) f._fbq = n;
        n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
        t = b.createElement(e); t.async = !0; t.src = v;
        s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
      })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      C.fbPixelIds.forEach(function (id) { fbq('init', id); });
      fbq('track', 'PageView');
    }
    if (C.tiktok) {
      !(function (w, d, t) {
        w.TiktokAnalyticsObject = t;
        var ttq = w[t] = w[t] || [];
        ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie'];
        ttq.setAndDefer = function (t, e) { t[e] = function () { t.push([e].concat(Array.prototype.slice.call(arguments, 0))); }; };
        for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);
        ttq.instance = function (t) { var e = ttq._i[t] || []; for (var n = 0; n < ttq.methods.length; n++) ttq.setAndDefer(e, ttq.methods[n]); return e; };
        ttq.load = function (e, n) {
          var i = 'https://analytics.tiktok.com/i18n/pixel/events.js';
          ttq._i = ttq._i || {}; ttq._i[e] = []; ttq._i[e]._u = i;
          ttq._t = ttq._t || {}; ttq._t[e] = +new Date();
          ttq._o = ttq._o || {}; ttq._o[e] = n || {};
          var o = document.createElement('script'); o.type = 'text/javascript'; o.async = !0; o.src = i + '?sdkid=' + e + '&lib=' + t;
          var a = document.getElementsByTagName('script')[0]; a.parentNode.insertBefore(o, a);
        };
        ttq.load(C.tiktok);
        ttq.page();
      })(window, document, 'ttq');
    }
  }

  window.vtrack = function (name, payload) {
    var C = window.VELORA_TRACKING || {};
    if ((C.events || {})[name] === false) return;
    payload = payload || {};
    try {
      if (window.fbq && C.fbPixelIds && C.fbPixelIds.length) {
        fbq('track', name, {
          value: payload.value,
          currency: payload.currency || C.currency || 'BDT',
          content_ids: payload.ids,
          contents: payload.items,
          content_type: 'product'
        });
      }
      if (window.gtag && C.ga4) {
        gtag('event', name === 'Purchase' ? 'purchase' : name.toLowerCase(), {
          currency: payload.currency || C.currency || 'BDT',
          value: payload.value,
          transaction_id: payload.order_id,
          items: (payload.items || []).map(function (i) {
            return { item_id: i.id, item_name: i.name, price: i.price, quantity: i.qty };
          })
        });
      }
      if (window.ttq && C.tiktok) {
        ttq.track(name === 'Purchase' ? 'CompletePayment' : name, {
          value: payload.value,
          currency: payload.currency || C.currency || 'BDT',
          contents: payload.items
        });
      }
    } catch (e) {}
  };

  fetch('/api/settings/tracking')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (cfg) {
      if (cfg) applyConfig(cfg);
      else if (window.VELORA_TRACKING) applyConfig(window.VELORA_TRACKING);
    })
    .catch(function () {
      if (window.VELORA_TRACKING) applyConfig(window.VELORA_TRACKING);
    });
})();
