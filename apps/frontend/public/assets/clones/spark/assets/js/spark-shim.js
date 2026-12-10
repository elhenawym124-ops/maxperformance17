/* SPARK clone — offline Shopify shim + local cart engine. */
(function () {
  'use strict';

  var CART_KEY = 'spark_cart_v1';
  var CURRENCY_KEY = 'spark_currency';
  var LANG_KEY = 'spark_language';
  var RATES = { CAD: 1, USD: 0.73, EUR: 0.6584, EGP: 36.5 };
  var SYMBOLS = { CAD: '$', USD: '$', EUR: '€', EGP: 'E£' };

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }
  function getCurrency() {
    var c = (localStorage.getItem(CURRENCY_KEY) || 'CAD').toUpperCase();
    return RATES[c] ? c : 'CAD';
  }
  function setCurrency(c) {
    c = String(c || '').toUpperCase();
    if (!RATES[c]) c = 'CAD';
    localStorage.setItem(CURRENCY_KEY, c);
    document.documentElement.setAttribute('data-spark-currency', c);
  }
  function getLanguage() {
    var params = new URLSearchParams(location.search);
    var fromUrl = params.get('lang');
    if (fromUrl === 'ar' || fromUrl === 'en') return fromUrl;
    var stored = localStorage.getItem(LANG_KEY);
    return stored === 'ar' ? 'ar' : 'en';
  }
  function setLanguage(l) {
    localStorage.setItem(LANG_KEY, l === 'ar' ? 'ar' : 'en');
  }
  function convert(cents) {
    return Math.round((Number(cents) || 0) * RATES[getCurrency()]);
  }
  function formatNumber(n, decimals) {
    var parts = Number(n).toFixed(decimals).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts;
  }
  function formatMoney(cents, currency) {
    currency = currency || getCurrency();
    var value = (Number(cents) || 0) / 100;
    var sym = SYMBOLS[currency] || '$';
    if (currency === 'EUR') {
      var p = formatNumber(value, 2);
      return sym + p[0] + (p[1] ? ',' + p[1] : '');
    }
    var q = formatNumber(value, 2);
    return sym + q[0] + (q[1] ? '.' + q[1] : '');
  }
  function shopifyMoneyFormat() {
    var c = getCurrency();
    if (c === 'EUR') return '€{{amount_with_comma_separator}}';
    if (c === 'EGP') return 'E£{{amount}}';
    return '${{amount}}';
  }
  // theme.min.js captures window.theme.moneyFormat at load.
  if (window.theme) window.theme.moneyFormat = shopifyMoneyFormat();

  var catalog = window.SPARK_CATALOG || [];
  var variantIndex = {};
  catalog.forEach(function (product) {
    (product.variants || []).forEach(function (variant) {
      variantIndex[String(variant.id)] = { product: product, variant: variant };
    });
  });

  function cartItems() {
    var items = readJSON(CART_KEY, []);
    return Array.isArray(items) ? items : [];
  }
  function saveCart(items) {
    writeJSON(CART_KEY, items);
    document.dispatchEvent(new CustomEvent('spark:cart-changed', { detail: { items: items } }));
  }
  function addItem(variantId, quantity, properties) {
    quantity = Math.max(1, parseInt(quantity || 1, 10));
    var found = variantIndex[String(variantId)];
    if (!found) return null;
    var product = found.product;
    var variant = found.variant;
    var items = cartItems();
    var existing = items.find(function (item) {
      return String(item.variantId) === String(variantId) && JSON.stringify(item.properties || {}) === JSON.stringify(properties || {});
    });
    if (existing) {
      existing.quantity += quantity;
    } else {
      items.push({
        variantId: String(variantId),
        productId: String(product.handle),
        handle: product.handle,
        title: product.title,
        variantTitle: variant.title,
        options: [
          variant.option1 ? { name: (product.options && product.options[0] && product.options[0].name) || 'Option', value: variant.option1 } : null,
          variant.option2 ? { name: (product.options && product.options[1] && product.options[1].name) || 'Option', value: variant.option2 } : null,
          variant.option3 ? { name: (product.options && product.options[2] && product.options[2].name) || 'Option', value: variant.option3 } : null,
        ].filter(Boolean),
        priceCad: Number(variant.price || product.cadPrice || 0),
        image: (product.images && product.images[0]) || '',
        quantity: quantity,
        properties: properties || {},
      });
    }
    saveCart(items);
    return { product: product, variant: variant, quantity: quantity };
  }
  function updateItem(variantId, quantity) {
    var items = cartItems();
    var idx = items.findIndex(function (item) {
      return String(item.variantId) === String(variantId);
    });
    if (idx === -1) return;
    if (quantity <= 0) items.splice(idx, 1);
    else items[idx].quantity = quantity;
    saveCart(items);
  }
  function removeItem(variantId) {
    updateItem(variantId, 0);
  }
  function clearCart() {
    saveCart([]);
  }
  function cartCount() {
    return cartItems().reduce(function (sum, item) {
      return sum + (parseInt(item.quantity, 10) || 0);
    }, 0);
  }
  function cartSubtotalCad() {
    return cartItems().reduce(function (sum, item) {
      return sum + (Number(item.priceCad) || 0) * (parseInt(item.quantity, 10) || 0);
    }, 0);
  }
  function shopifyCart() {
    var currency = getCurrency();
    var items = cartItems().map(function (item, i) {
      var unit = convert(item.priceCad);
      var line = unit * (parseInt(item.quantity, 10) || 0);
      var image = item.image ? 'assets/img/' + item.image : '';
      return {
        id: Number(item.variantId) || i + 1,
        variant_id: Number(item.variantId) || i + 1,
        product_id: Number(item.variantId) || i + 1,
        title: item.title,
        product_title: item.title,
        variant_title: item.variantTitle,
        name: item.title,
        url: 'product-' + item.handle + '.html',
        image: image,
        featured_image: image ? { url: image, alt: item.title } : null,
        price: unit,
        final_price: unit,
        original_price: unit,
        line_price: line,
        quantity: item.quantity,
        options_with_values: item.options || [],
        properties: item.properties || {},
        selling_plan_allocation: null,
        line_level_discount_allocations: [],
        unit_price: null,
        unit_price_measurement: null,
      };
    });
    var total = items.reduce(function (sum, i) {
      return sum + i.line_price;
    }, 0);
    return {
      token: 'spark-local-cart',
      note: null,
      attributes: {},
      original_total_price: total,
      total_price: total,
      total_discount: 0,
      total_weight: 0,
      item_count: items.reduce(function (s, i) { return s + i.quantity; }, 0),
      items: items,
      sorted: items,
      currency: currency,
      cart_level_discount_applications: [],
      requires_shipping: true,
    };
  }

  function jsonResponse(data, status) {
    return new Response(JSON.stringify(data), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  function htmlResponse(html) {
    return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } });
  }
  function parseBody(init) {
    var body = init && init.body;
    if (!body) return {};
    if (typeof body === 'string') {
      if (body.trim().startsWith('{')) {
        try { return JSON.parse(body); } catch (e) {}
      }
      var out = {};
      new URLSearchParams(body).forEach(function (v, k) {
        out[k] = v;
      });
      return out;
    }
    return {};
  }

  function searchResults(query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return '';
    var matches = catalog.filter(function (p) {
      return (p.title + ' ' + p.cardTitle + ' ' + (p.type || '') + ' ' + (p.tags || []).join(' ')).toLowerCase().includes(q);
    }).slice(0, 6);
    if (!matches.length) return '<div id="shopify-section-predictive-search"><p class="quick-search__empty">No results found.</p></div>';
    return (
      '<div id="shopify-section-predictive-search"><div class="quick-search__products">' +
      matches
        .map(function (p) {
          return (
            '<a class="quick-search__product" href="product-' + p.handle + '.html">' +
            '<span class="quick-search__product-image"><img src="assets/img/' + (p.images[0] || '') + '?v=20261210a" alt=""></span>' +
            '<span class="quick-search__product-title">' + p.title + '</span>' +
            '<span class="quick-search__product-price">' + p.price + '</span>' +
            '</a>'
          );
        })
        .join('') +
      '</div></div>'
    );
  }

  // Preserve the native fetch for everything that is not a mock endpoint.
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input && input.url ? input.url : '';
    var parsed;
    try {
      parsed = new URL(url, location.href);
    } catch (e) {
      return nativeFetch ? nativeFetch(input, init) : Promise.reject(e);
    }
    var path = parsed.pathname.replace(/^\/{2,}/, '/');
    var method = ((init && init.method) || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();

    if (path === '/cart.js' && method === 'GET') return Promise.resolve(jsonResponse(shopifyCart()));
    if (path === '/cart/clear.js') {
      clearCart();
      return Promise.resolve(jsonResponse(shopifyCart()));
    }
    if (path === '/cart/add.js') {
      var body = parseBody(init);
      var added = addItem(body.id || body.variant_id, body.quantity || body.qty || 1, body.properties);
      if (!added) return Promise.resolve(jsonResponse({ status: 422, description: 'Product unavailable.' }, 422));
      return Promise.resolve(jsonResponse(shopifyCart().items.slice(-1)[0] || {}));
    }
    if (path === '/cart/change.js') {
      var change = parseBody(init);
      var items = cartItems();
      var line = parseInt(change.line || change.id, 10);
      if (!isNaN(line) && line > 0 && items[line - 1]) {
        updateItem(items[line - 1].variantId, parseInt(change.quantity, 10) || 0);
      }
      return Promise.resolve(jsonResponse(shopifyCart()));
    }
    if (path === '/search/suggest') {
      return Promise.resolve(htmlResponse(searchResults(parsed.searchParams.get('q'))));
    }
    if (path.indexOf('/recommendations/products') === 0) {
      var recSection = document.querySelector('[id$="__recommendations"]');
      return Promise.resolve(htmlResponse(recSection ? recSection.innerHTML : ''));
    }
    if (path.indexOf('/variants/') === 0) {
      return Promise.resolve(htmlResponse(
        '<div><div data-store-availability-list-content><p>In stock, ready to be shipped</p></div></div>',
      ));
    }
    if (path.indexOf('/products/') === 0 && parsed.searchParams.get('section_id') === 'quick-add-product') {
      return Promise.resolve(htmlResponse('<div data-quick-add-product></div>'));
    }
    var productMatch = path.match(/^\/products\/([^/]+)\.js$/);
    if (productMatch) {
      var product = catalog.find(function (p) { return p.handle === productMatch[1]; });
      if (product) {
        return Promise.resolve(jsonResponse({
          id: product.variants[0] ? product.variants[0].id : 1,
          title: product.title,
          handle: product.handle,
          description: product.description,
          price: product.cadPrice,
          available: true,
          url: 'product-' + product.handle + '.html',
          images: (product.images || []).map(function (img) { return 'assets/img/' + img; }),
          featured_image: product.images && product.images[0] ? 'assets/img/' + product.images[0] : null,
          options: product.options || [],
          variants: (product.variants || []).map(function (v) {
            return {
              id: v.id,
              title: v.title,
              option1: v.option1,
              option2: v.option2,
              option3: v.option3,
              options: [v.option1, v.option2, v.option3].filter(Boolean),
              price: v.price,
              available: v.available,
              featured_image: v.featured_image,
              name: product.title + ' - ' + v.title,
              public_title: v.title,
            };
          }),
        }));
      }
      return Promise.resolve(jsonResponse({ status: 404, description: 'Product not found' }, 404));
    }
    return nativeFetch ? nativeFetch(input, init) : Promise.reject(new Error('fetch unavailable'));
  };

  window.SparkStore = {
    rates: RATES,
    getCurrency: getCurrency,
    setCurrency: setCurrency,
    getLanguage: getLanguage,
    setLanguage: setLanguage,
    convert: convert,
    formatMoney: formatMoney,
    shopifyMoneyFormat: shopifyMoneyFormat,
    items: cartItems,
    addItem: addItem,
    updateItem: updateItem,
    removeItem: removeItem,
    clear: clearCart,
    count: cartCount,
    subtotalCad: cartSubtotalCad,
    subtotal: function () {
      return convert(cartSubtotalCad());
    },
    shopifyCart: shopifyCart,
    variantFor: function (id) {
      return variantIndex[String(id)];
    },
    catalog: catalog,
  };

  // Initialize the visible currency on the root element early.
  document.documentElement.setAttribute('data-spark-currency', getCurrency());
  document.documentElement.setAttribute('data-spark-language', getLanguage());
})();
