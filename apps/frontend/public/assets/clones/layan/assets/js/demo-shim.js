/*
 * Layan static demo layer.
 * Replaces the Zid runtime with a small localStorage cart + wishlist so the
 * mirrored pages stay fully interactive without the store backend.
 */
(function () {
  'use strict';

  var CART_KEY = 'layan_demo_cart_v1';
  var WISH_KEY = 'layan_demo_wish_v1';
  var IS_EN =
    document.documentElement.lang === 'en' ||
    /\/en(\/|$)/.test(location.pathname);
  var CURRENCY = IS_EN ? 'SAR' : 'ر.س';
  var T = {
    added: IS_EN ? 'Added to cart — ready to checkout' : 'تمت الإضافة للسلة - يمكنك إتمام الشراء',
    out: IS_EN ? 'This item is out of stock' : 'نفدت الكمية من هذا المنتج',
    coupon: IS_EN ? 'Coupons are disabled in this demo' : 'الكوبونات غير مفعّلة في النسخة التجريبية',
    buyDemo: IS_EN ? 'Added to cart — complete the order from the cart' : 'تمت الإضافة للسلة — أكمل الشراء من السلة',
    wishAdd: IS_EN ? 'Added to wishlist' : 'تمت الإضافة إلى قائمة الأمنيات',
    wishRemove: IS_EN ? 'Removed from wishlist' : 'تمت الإزالة من قائمة الأمنيات',
    login: IS_EN ? 'Login is not available in this static demo' : 'تسجيل الدخول غير متاح في النسخة التجريبية الثابتة',
    block: IS_EN ? 'This page needs the live Zid store' : 'هذه الصفحة تحتاج متجر زد الفعلي',
    remove: IS_EN ? 'Removed from cart' : 'تم حذف المنتج من السلة',
    country: IS_EN ? 'Country and currency are fixed for this demo' : 'الدولة والعملة ثابتة في النسخة التجريبية',
    subtotal: IS_EN ? 'Subtotal' : 'المجموع الفرعي',
    shipping: IS_EN ? 'Shipping' : 'الشحن',
    shippingCalc: IS_EN ? 'Calculated at checkout' : 'يُحسب عند الدفع',
    total: IS_EN ? 'Total' : 'الإجمالي',
    vat: IS_EN ? 'VAT included' : 'شامل ضريبة القيمة المضافة',
    freeShipAdd: IS_EN ? 'Add ' : 'أضف منتجات بقيمة ',
    freeShipTail: IS_EN ? ' more for free shipping' : ' لتحصل على شحن مجاني',
    freeShipDone: IS_EN ? 'Free shipping unlocked' : 'تم تطبيق الشحن المجاني',
  };

  function read(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function num(n) { return Number(n) || 0; }
  function fmt(n) {
    var v = num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return IS_EN ? CURRENCY + ' ' + v : v + ' ' + CURRENCY;
  }
  function rootPath(p) {
    var s = String(p || '');
    var m = s.match(/(?:^|\/)(assets\/.*)$/);
    if (m) return m[1];
    return s.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
  }
  function displayAsset(p) {
    var s = String(p || '');
    if (/^https?:\/\//.test(s) && !/\/assets\//.test(s)) return s;
    var clean = rootPath(s);
    if (!clean) return '';
    return IS_EN ? '../' + clean : clean;
  }

  /* ---------- toast ---------- */
  var toastEl = null;
  function toast(msg, type) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'layan-demo-toast';
      toastEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span></span>';
      document.body.appendChild(toastEl);
    }
    toastEl.classList.toggle('is-error', type === 'error');
    toastEl.querySelector('span').textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  /* ---------- cart ---------- */
  var cart = read(CART_KEY, []);
  function saveCart() {
    write(CART_KEY, cart);
    window.dispatchEvent(new CustomEvent('layan:cart-updated', { detail: cartPayload() }));
  }
  function qtyOf(id) {
    var item = null;
    for (var i = 0; i < cart.length; i++) if (cart[i].id === id) item = cart[i];
    return item ? item.qty : 0;
  }
  function cartPayload() {
    var subtotal = 0, before = 0, qty = 0;
    var products = cart.map(function (it) {
      subtotal += num(it.price) * it.qty;
      before += num(it.oldPrice || it.price) * it.qty;
      qty += it.qty;
      return {
        id: it.id,
        quantity: it.qty,
        name: it.name,
        url: it.url || 'product.html',
        options: it.options && it.options.length ? [{ name: '', value: it.options.join(' · ') }] : [],
        images: it.image ? [{ thumbs: { small: it.image } }] : [],
        total: num(it.price) * it.qty,
        total_string: fmt(num(it.price) * it.qty),
        total_before: it.oldPrice ? num(it.oldPrice) * it.qty : null,
        total_before_string: it.oldPrice ? fmt(num(it.oldPrice) * it.qty) : ''
      };
    });
    return {
      id: 'demo-cart',
      cart_items_quantity: qty,
      products_count: qty,
      products: products,
      currency: { cart_currency: { code: CURRENCY } },
      total: { title: T.total, value: subtotal, value_string: fmt(subtotal) },
      subtotal_before: before
    };
  }
  function addItem(item) {
    var found = null;
    for (var i = 0; i < cart.length; i++) {
      if (cart[i].id === item.id && JSON.stringify(cart[i].options || []) === JSON.stringify(item.options || [])) found = cart[i];
    }
    if (found) found.qty += item.qty;
    else cart.push(item);
    saveCart();
  }

  /* ---------- product info from the DOM ---------- */
  var registryCache = null;
  function priceFrom(el) {
    if (!el) return 0;
    var t = (el.textContent || '').replace(/[^\d.,]/g, '').replace(/,/g, '');
    return parseFloat(t) || 0;
  }
  function buildRegistry() {
    var map = {};
    var cards = document.querySelectorAll('.product-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var id = '';
      var btn = card.querySelector('[onclick*="productCartAddToCart"]');
      if (btn) {
        var m = btn.getAttribute('onclick').match(/productCartAddToCart\(this,\s*'([^']+)'\)/);
        if (m) id = m[1];
      }
      if (!id) {
        var w = card.querySelector('[data-product-wishlist-id]');
        if (w) id = w.getAttribute('data-product-wishlist-id');
      }
      if (!id) continue;
      var img = card.querySelector('img[id^="product-card-img"]');
      var link = card.querySelector('h3 a') || card.querySelector('a[href]');
      var nameEl = card.querySelector('h3');
      var priceEl = card.querySelector('[data-price-card]');
      var saleEl = card.querySelector('[data-sale-price-card]');
      map[id] = {
        id: id,
        name: nameEl ? nameEl.textContent.trim() : '',
        image: img ? (img.currentSrc || img.src) : '',
        url: link ? link.getAttribute('href') : 'product.html',
        price: priceFrom(priceEl),
        priceText: priceEl ? priceEl.textContent.trim() : '',
        oldPrice: saleEl ? priceFrom(saleEl) : null
      };
    }

    var pdpId = document.getElementById('product-id');
    if (pdpId && pdpId.value) {
      var idp = pdpId.value;
      var h1 = document.querySelector('h1');
      var mainImg = document.getElementById('main-image');
      var pEl = document.querySelector('.product-formatted-price');
      var oEl = document.querySelector('.product-formatted-price-old');
      var opts = [];
      var act = document.querySelectorAll('#product-variants-options li.active, #product-variants-options [aria-selected="true"]');
      for (var k = 0; k < act.length; k++) {
        var lbl = act[k].getAttribute('data-value') || act[k].textContent;
        if (lbl && lbl.trim()) opts.push(lbl.trim());
      }
      if (map[idp]) {
        map[idp].price = priceFrom(pEl) || map[idp].price;
        map[idp].priceText = pEl ? pEl.textContent.trim() : map[idp].priceText;
        map[idp].oldPrice = oEl ? priceFrom(oEl) : map[idp].oldPrice;
        map[idp].name = h1 ? h1.textContent.trim() : map[idp].name;
        map[idp].image = mainImg ? (mainImg.currentSrc || mainImg.src) : map[idp].image;
      } else {
        map[idp] = {
          id: idp,
          name: h1 ? h1.textContent.trim() : document.title,
          image: mainImg ? (mainImg.currentSrc || mainImg.src) : '',
          url: location.pathname.split('/').pop() || 'product.html',
          price: priceFrom(pEl),
          priceText: pEl ? pEl.textContent.trim() : '',
          oldPrice: oEl ? priceFrom(oEl) : null
        };
      }
      map[idp].options = opts;
    }
    return map;
  }
  function registry() {
    if (!registryCache) registryCache = buildRegistry();
    return registryCache;
  }
  function resolveProduct(id) {
    var map = registry();
    if (map[id]) return map[id];
    /* look up a product link anywhere on the page */
    var links = document.querySelectorAll('a[href*="' + id + '"]');
    if (links.length) {
      return { id: id, name: '', image: '', url: links[0].getAttribute('href'), price: 0 };
    }
    return { id: id, name: 'منتج', image: '', url: 'product.html', price: 0 };
  }

  /* ---------- badge ---------- */
  function refreshBadge() {
    var qty = cart.reduce(function (s, i) { return s + i.qty; }, 0);
    var badges = document.querySelectorAll('.cart-badge');
    for (var i = 0; i < badges.length; i++) {
      badges[i].textContent = qty;
      badges[i].classList.toggle('hidden', qty <= 0);
    }
  }

  /* ---------- zid shim ---------- */
  var zid = {
    cart: {
      get: function () {
        return Promise.resolve(cartPayload());
      },
      addProduct: function (payload) {
        payload = payload || {};
        var id = payload.product_id;
        var qty = parseInt(payload.quantity, 10) || 1;
        var options = [];
        if (!id || payload.form_id === 'product-form') {
          var inp = document.getElementById('product-id');
          if (inp && inp.value) id = inp.value;
          var q = document.getElementById('product-quantity');
          if (q && !payload.quantity) qty = parseInt(q.value, 10) || 1;
          var info = resolveProduct(id);
          options = info.options || [];
        }
        var info = resolveProduct(id);
        addItem({ id: id, qty: qty, name: info.name, image: info.image, url: info.url, price: info.price, oldPrice: info.oldPrice, options: options });
        refreshBadge();
        return Promise.resolve({ item: { id: id, quantity: qty }, cart_items_quantity: cart.reduce(function (s, i) { return s + i.qty; }, 0) });
      },
      updateProduct: function (payload) {
        payload = payload || {};
        for (var i = 0; i < cart.length; i++) {
          if (cart[i].id === payload.product_id) {
            cart[i].qty = Math.max(0, parseInt(payload.quantity, 10) || 0);
            if (cart[i].qty === 0) cart.splice(i, 1);
            break;
          }
        }
        saveCart();
        refreshBadge();
        return Promise.resolve({ cart_items_quantity: cart.reduce(function (s, i) { return s + i.qty; }, 0) });
      },
      removeProduct: function (payload) {
        payload = payload || {};
        for (var i = cart.length - 1; i >= 0; i--) if (cart[i].id === payload.product_id) cart.splice(i, 1);
        saveCart();
        refreshBadge();
        return Promise.resolve(true);
      },
      buyNow: function () {
        var inp = document.getElementById('product-id');
        var q = document.getElementById('product-quantity');
        if (inp && inp.value) {
          var info = resolveProduct(inp.value);
          addItem({ id: info.id, qty: parseInt(q && q.value, 10) || 1, name: info.name, image: info.image, url: info.url, price: info.price, oldPrice: info.oldPrice, options: info.options || [] });
          refreshBadge();
        }
        if (window.openCart) window.openCart();
        toast(T.buyDemo);
        return Promise.resolve(true);
      },
      applyCoupon: function () {
        toast(T.coupon);
        return Promise.reject(new Error('demo'));
      },
      removeCoupons: function () {
        return Promise.reject(new Error('demo'));
      }
    },
    account: {
      get: function () { return Promise.resolve(null); },
      wishlists: function () { return Promise.resolve({ results: [] }); },
      addToWishlists: function () { return Promise.resolve(true); },
      removeFromWishlist: function () { return Promise.resolve(true); }
    },
    toaster: {
      showSuccess: function (msg) { toast(msg ? window._(msg) : (IS_EN ? 'Done' : 'تمت العملية')); },
      showError: function (msg) { toast(msg ? window._(msg) : (IS_EN ? 'Something went wrong' : 'حدث خطأ'), 'error'); }
    }
  };
  window.zid = zid;
  window.customerAuthState = window.customerAuthState || { isAuthenticated: false, isGuest: true };
  var EN_KEYS = {
    add_to_wishlist: 'Product added to wishlist',
    add_to_cart: 'Product added to cart',
    update_to_cart: 'Cart quantity updated',
    remove_to_wishlist: 'Product removed from wishlist',
    remove_product_successfully: 'Product removed from cart',
    remove_product_error: 'Could not remove the product',
    message_failed_cart: 'Could not add the product to cart, please try again',
    sent_successfully: 'Sent successfully',
    hello: 'Hello',
    discount_cart_sidebar: 'Discount code:',
    cart_count: '%s items',
    'Remove from cart': 'Remove from cart',
    Decrease: 'Decrease',
    Increase: 'Increase',
    Hello: 'Hello',
  };
  var themeTranslate = window._;
  window._ = function (k) {
    if (IS_EN) return EN_KEYS[k] || k;
    if (typeof themeTranslate === 'function') return themeTranslate(k);
    return k;
  };
  window.layanIcon = window.layanIcon || function () { return ''; };

  /* empty-json response for the theme's remaining /api calls */
  var nativeFetch = window.fetch;
  function jsonResponse(obj) {
    return new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : input.url;
      var u = new URL(url, location.href);
      if (u.origin === location.origin && u.pathname.indexOf('/api/') === 0) {
        var pm = u.pathname.match(/^\/api\/v1\/products\/([0-9a-f-]{36})$/i);
        if (pm) {
          return nativeFetch((IS_EN ? '../' : '') + 'assets/data/products/' + pm[1].toLowerCase() + '.json')
            .then(function (r) { return r.ok ? r : jsonResponse({ variants: [] }); })
            .catch(function () { return jsonResponse({ variants: [] }); });
        }
        return Promise.resolve(jsonResponse({ results: [], data: [], status: 'success' }));
      }
    } catch (e) {}
    return nativeFetch.apply(this, arguments);
  };

  /* ---------- wishlist ---------- */
  function wishlist() { return read(WISH_KEY, []); }
  function syncWishlist() {
    var list = wishlist();
    var nodes = document.querySelectorAll('.add-to-wishlist[data-product-wishlist-id]');
    for (var i = 0; i < nodes.length; i++) {
      var on = list.indexOf(nodes[i].getAttribute('data-product-wishlist-id')) !== -1;
      nodes[i].classList.toggle('is-active', on);
      var b = nodes[i].querySelector('.wishlist-btn');
      if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  window.addToWishlist = function (el, id) {
    var list = wishlist();
    var box = el && el.closest ? el.closest('.add-to-wishlist') : null;
    var idx = list.indexOf(id);
    if (idx === -1) { list.push(id); toast(T.wishAdd); }
    else { list.splice(idx, 1); toast(T.wishRemove); }
    write(WISH_KEY, list);
    if (box) {
      box.classList.toggle('is-active', idx === -1);
      var b = box.querySelector('.wishlist-btn');
      if (b) b.setAttribute('aria-pressed', idx === -1 ? 'true' : 'false');
    }
  };
  window.removeFromWishlist = window.addToWishlist;
  window.fetchWishlist = syncWishlist;
  window.setWishlistState = function (id, active) {
    var box = document.querySelector('.add-to-wishlist[data-product-wishlist-id="' + id + '"]');
    if (box) box.classList.toggle('is-active', !!active);
  };

  /* ---------- language switch + links that need a real backend ---------- */
  window.zidOpenRegionSettingDialog = function (el) {
    var label = (el && el.textContent ? el.textContent : '').trim();
    var file = location.pathname.split('/').pop() || 'index.html';
    if (/English/i.test(label)) {
      location.href = 'en/' + file;
      return;
    }
    if (/العربية|Arabic/i.test(label)) {
      location.href = '../' + file;
      return;
    }
    toast(T.country);
  };
  window.handleLoginAction = function () {
    toast(T.login);
  };
  function syncPreviewCartAndCheckout() {
    if (window.top === window) {
      toast(T.block);
      return;
    }
    try {
      var topUrl = new URL(window.top.location.href);
      var themeId = topUrl.searchParams.get('previewTheme') || '';
      var key = 'sf-cart-storage' + (themeId ? ':preview:' + themeId : '');
      var items = cart.map(function (it) {
        var absoluteImage = '';
        try { absoluteImage = new URL(it.image || '', location.href).href; } catch (e) {}
        return {
          id: it.id,
          productId: it.id,
          name: it.name,
          price: num(it.price),
          quantity: it.qty,
          imageUrl: absoluteImage,
          attributes: it.options && it.options.length ? { Option: it.options.join(' / ') } : undefined,
        };
      });
      window.localStorage.setItem(key, JSON.stringify({ state: { items: items }, version: 0 }));
      var checkoutSearch = new URLSearchParams(topUrl.search);
      checkoutSearch.set('lang', IS_EN ? 'en' : 'ar');
      window.top.location.href = '/checkout?' + checkoutSearch.toString();
    } catch (e) {
      toast(T.block);
    }
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href="#demo-block"], a[href="/checkout"], a[href*="/auth/"]');
    if (!a) return;
    var label = (a.textContent || '').trim();
    if (a.getAttribute('href') === '#demo-block' && /complete|checkout|إتمام|الدفع/i.test(label)) {
      e.preventDefault();
      syncPreviewCartAndCheckout();
      return;
    }
    e.preventDefault();
    toast(T.block);
  });

  /* ---------- cart page renderer (the theme delegates it to Zid Kit) ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function renderCartPage() {
    var page = document.getElementById('cart-page');
    if (!page) return;
    var payload = cartPayload();
    var empty = payload.products_count <= 0;
    var withTotals = page.querySelector('.cart-products-with-totals');
    var count = page.querySelector('.cart-page-count');
    var emptyBox = page.querySelector('.cart-empty');
    if (withTotals) withTotals.classList.toggle('hidden', empty);
    if (count) {
      count.classList.toggle('hidden', empty);
      var n = page.querySelector('.cart-page-count-n');
      if (n) n.textContent = payload.products_count;
    }
    if (emptyBox) emptyBox.classList.toggle('hidden', !empty);
    if (empty) return;

    var list = page.querySelector('.template_for_cart_products_list');
    if (list) {
      list.innerHTML = cart.map(function (it) {
        var qty = '';
        var max = Math.max(10, it.qty);
        for (var q = 1; q <= max; q++) qty += '<option value="' + q + '"' + (q === it.qty ? ' selected' : '') + '>' + q + '</option>';
        return '<div class="cart-product-row-wrapper" data-id="' + esc(it.id) + '">' +
          '<div class="cart-product-row">' +
          '<div class="cart-product-col-img"><a class="cart-product-image-link" href="' + esc(it.url || 'product.html') + '"><img class="cart-product-image" src="' + esc(displayAsset(it.image)) + '" alt="' + esc(it.name) + '"></a></div>' +
          '<div class="cart-product-col-details"><h1><a href="' + esc(it.url || 'product.html') + '">' + esc(it.name) + '</a></h1>' +
          (it.options && it.options.length ? '<div class="custom-options-summary">' + esc(it.options.join(' · ')) + '</div>' : '') +
          '</div>' +
          '<div class="cart-products-action"><div class="cart-product-quantity-dropdown"><select data-demo-qty="' + esc(it.id) + '" aria-label="' + (IS_EN ? 'Quantity' : 'الكمية') + '">' + qty + '</select></div>' +
          '<div class="cart-product-delete"><a href="#" data-demo-remove="' + esc(it.id) + '" aria-label="' + (IS_EN ? 'Remove' : 'حذف') + '"><span class="prefix"></span><span class="icon-delete"></span></a></div></div>' +
          '<div class="cart-product-prices"><div class="totals"><span class="cart-product-total-price">' + fmt(num(it.price) * it.qty) + '</span>' +
          (it.oldPrice ? '<p class="cart-product-total-before-price">' + fmt(num(it.oldPrice) * it.qty) + '</p>' : '') +
          '</div></div>' +
          '</div></div>';
      }).join('');
    }

    var totals = page.querySelector('.cart-totals-div');
    if (totals) {
      totals.innerHTML =
        '<div class="flex justify-between gap-4"><span class="text-muted">' + T.subtotal + ' (' + payload.products_count + ')</span><span>' + fmt(payload.total.value) + '</span></div>' +
        '<div class="flex justify-between gap-4"><span class="text-muted">' + T.shipping + '</span><span class="text-muted">' + T.shippingCalc + '</span></div>';
      var old = page.querySelector('.cart-total-row');
      if (old) old.remove();
      totals.insertAdjacentHTML('afterend', '<div class="cart-total-row flex justify-between items-start gap-4 pt-5 mt-5 border-t border-line">' +
        '<div><span class="font-medium">' + T.total + '</span><p class="text-xs text-muted mt-1">' + T.vat + '</p></div>' +
        '<span class="font-display text-2xl">' + fmt(payload.total.value) + '</span></div>');
    }

    var fs = page.querySelector('.free-shipping-card');
    if (fs) {
      var threshold = 200;
      var total = num(payload.total.value);
      var left = Math.max(0, threshold - total);
      fs.classList.remove('hidden');
      var amt = fs.querySelector('.free-shipping-amount');
      if (amt) {
        amt.textContent = left > 0
          ? T.freeShipAdd + fmt(left) + T.freeShipTail
          : T.freeShipDone;
      }
      var fill = fs.querySelector('.free-shipping-progress-fill');
      if (fill) fill.style.width = Math.min(100, (total / threshold) * 100) + '%';
      var done = fs.querySelector('.free-shipping-done');
      if (done) done.classList.toggle('hidden', left > 0);
      var wrap = fs.querySelector('.free-shipping-progress-wrapper');
      if (wrap) wrap.classList.toggle('hidden', left <= 0);
    }
  }
  window.layanRenderCartPage = renderCartPage;

  document.addEventListener('change', function (e) {
    var sel = e.target.closest && e.target.closest('[data-demo-qty]');
    if (!sel) return;
    var id = sel.getAttribute('data-demo-qty');
    for (var i = 0; i < cart.length; i++) if (cart[i].id === id) cart[i].qty = parseInt(sel.value, 10) || 1;
    saveCart();
    refreshBadge();
    renderCartPage();
    if (typeof window.fetchCart === 'function') window.fetchCart();
  });
  document.addEventListener('click', function (e) {
    var del = e.target.closest && e.target.closest('[data-demo-remove]');
    if (!del) return;
    e.preventDefault();
    var id = del.getAttribute('data-demo-remove');
    for (var i = cart.length - 1; i >= 0; i--) if (cart[i].id === id) cart.splice(i, 1);
    saveCart();
    refreshBadge();
    renderCartPage();
    if (typeof window.fetchCart === 'function') window.fetchCart();
    toast(T.remove);
  });
  window.addEventListener('layan:cart-updated', function () { renderCartPage(); });

  /* ---------- boot ---------- */
  function boot() {
    refreshBadge();
    syncWishlist();
    renderCartPage();
    if (typeof window.fetchCart === 'function') window.fetchCart();
    window.dispatchEvent(new CustomEvent('layan:ready'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
