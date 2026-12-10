(function () {
  'use strict';

  // Color-variant swatches on product cards.
  //
  // The listing payload carries no variant data (Zid strips variants/options from
  // list results), so each variant-product card renders an empty
  // `[data-variant-swatches]` container that we fill lazily: when the card scrolls
  // into view we fetch the product API once, extract the distinct variant images,
  // and draw the circles. Clicking a circle swaps the card's main image.
  //
  // Scales to hundreds of cards: only in-viewport cards fetch, each URL is fetched
  // at most once (cached), and there is a single delegated click listener.

  var MAX_SWATCHES = 5;
  var COLOR_KEYWORDS = ['الالوان', 'اللون', 'الوان', 'لون', 'color', 'colors', 'colour', 'colours'];
  var VISUAL_TYPES = ['color', 'image', 'icon'];
  var ACTIVE_RING = '0 0 0 2px var(--layan-bg, #fff), 0 0 0 3.5px var(--layan-ink, #2A1A1F)';

  // productApiUrl -> Promise<variantList>
  var cache = {};

  // ---- data helpers ---------------------------------------------------------

  // Lowercase + fold Arabic hamza/madda alefs to bare alef, so "الألوان" matches "الالوان".
  function normalize(s) {
    return String(s || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا');
  }

  // Attribute values may be a plain string or an { ar, en } object.
  function textOf(v) {
    if (v && typeof v === 'object') {
      var lang = (document.documentElement.lang || 'ar').slice(0, 2);
      return v[lang] || v.ar || v.en || '';
    }
    return v || '';
  }

  function isAvailable(variant) {
    if (!variant) return false;
    if (variant.in_stock === true || variant.is_infinite === true) return true;
    if (variant.in_stock === false) return false;
    if (typeof variant.quantity === 'number') return variant.quantity > 0;
    var stocks = variant.stocks;
    if (Array.isArray(stocks) && stocks.length) {
      return stocks.some(function (s) { return s && (s.is_infinite || (s.available_quantity || 0) > 0); });
    }
    return true; // unknown -> assume available
  }

  function pickImage(variant) {
    var img = (variant && variant.main_image && variant.main_image.image)
      || (variant && variant.images && variant.images[0] && variant.images[0].image);
    if (!img) return null;
    var thumb = img.thumbnail || img.small || img.medium || img.large || img.full_size;
    var large = img.large || img.full_size || img.medium || thumb;
    if (!thumb) return null;
    return { thumb: String(thumb).trim(), large: String(large).trim() };
  }

  function changePrice(variant) {
      return variant.formatted_price;
  }
  function changeSalePrice(variant) {
    if (variant && variant.formatted_sale_price) {
        return variant.formatted_sale_price;
    } else {
      return 0;
    }
  }

  // Flatten a list of {image:{...}} entries to [{ thumb, large }, ...].
  function toImageList(arr) {
    var list = [];
    (arr || []).forEach(function (im) {
      var image = im && im.image;
      if (!image) return;
      var thumb = image.thumbnail || image.small || image.medium || image.large || image.full_size;
      var large = image.large || image.full_size || image.medium || thumb;
      if (thumb) list.push({ thumb: String(thumb).trim(), large: String(large).trim() });
    });
    return list;
  }

  // All of a variant's images / media as [{ thumb, large }, ...].
  function pickImages(variant) { return toImageList(variant && variant.images); }
  function pickMedia(variant) { return toImageList(variant && variant.media); }

  // Value of the variant's visual (color / image) attribute, or null if it has none.
  // Null => variant differs only by size/other options, so no swatch is drawn for it.
  // Zid marks the choice type on the attribute; the name keywords are a fallback for
  // stores whose color option was created as a plain "default" type.
  function colorValue(variant) {
    var attrs = (variant && variant.attributes) || [];
    for (var i = 0; i < attrs.length; i++) {
      var a = attrs[i];
      if (!a) continue;
      if (VISUAL_TYPES.indexOf(a.type) !== -1) return textOf(a.value);
      var name = normalize(textOf(a.name) || a.slug);
      for (var k = 0; k < COLOR_KEYWORDS.length; k++) {
        if (name.indexOf(normalize(COLOR_KEYWORDS[k])) !== -1) return textOf(a.value);
      }
    }
    return null;
  }

  // Turn an API product into a deduped list of { thumb, large, label }.
  function extractVariants(json) {
    var product = (json && (json.variants ? json : json.product || json.data)) || {};
    var variants = product.variants;
    if (!Array.isArray(variants)) return [];

    var out = [];
    var index = {};
    variants.forEach(function (variant) {
      var media = pickMedia(variant);
      var images = pickImages(variant);
      // Prefer media for the displayed image; fall back to images / main_image.
      var img = media[0] || images[0] || pickImage(variant);
      if (!img) return;
      // Only color-typed variants get a swatch. Skip size/other options.
      var label = colorValue(variant);
      if (label === null) return;
      var available = isAvailable(variant);

      // Keep the full raw variant, then layer the derived fields on top so any
      // backend property (sku, formatted_price, stocks, ...) is usable directly.
      var item = Object.assign({}, variant, {
        thumb: img.thumb,
        large: img.large,
        images: images,
        media: media,
        label: label,
        available: available,
        price: changePrice(variant),
        sale_price: changeSalePrice(variant)
      });

      var key = normalize(label) || img.thumb;
      if (key in index) {
        // Prefer an available variant if a duplicate color was seen out of stock.
        var prev = out[index[key]];
        if (!prev.available && available) out[index[key]] = item;
        return;
      }
      index[key] = out.length;
      out.push(item);
    });
    return out;
  }

  function fetchVariants(url) {
    if (!cache[url]) {
      cache[url] = fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(extractVariants)
        .catch(function () { return []; });
    }
    return cache[url];
  }

  // ---- rendering ------------------------------------------------------------

  function render(container, items) {
    if (!items.length) return;
    var cardImg = container.getAttribute('data-card-img');
    var frag = document.createDocumentFragment();

    items.slice(0, MAX_SWATCHES).forEach(function (it) {
      // Images come from media (fallback images/thumb).
      var gallery = (it.media && it.media.length) ? it.media : (it.images || []);
      var fallback = { thumb: it.thumb, large: it.large };
      // Swatch button and main card image both show the first image.
      var swatchImg = gallery[0] || fallback;
      var mainImg = swatchImg;

      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'card-swatch swatch w-4 h-4 rounded-full bg-cover bg-center transition-all duration-150 relative';
      b.style.backgroundImage = "url('" + swatchImg.large + "')";

      if (it.available) {
        b.className += ' cursor-pointer';
      } else {
        // Out of stock: dim, strike through, not clickable.
        b.className += ' card-swatch-disabled opacity-40 cursor-not-allowed grayscale';
        b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
        var line = document.createElement('span');
        line.className = 'absolute inset-0 flex items-center justify-center';
        line.innerHTML = '<span class="block w-full h-px bg-ink rotate-45"></span>';
        b.appendChild(line);
      }
      var label = it.label + (it.available ? '' : ' — out of stock');
      if (it.label) { b.title = label; b.setAttribute('aria-label', label); }
      b.setAttribute('data-swap-src', mainImg.large);
      if (gallery[1] && gallery[1].large !== mainImg.large) b.setAttribute('data-swap-alt', gallery[1].large);

      if (cardImg) b.setAttribute('data-card-img', cardImg);

      if (it.sale_price) {
        b.setAttribute('data-swap-sale-price', it.sale_price);
        b.setAttribute('data-swap-price', it.price);
      } else {
        b.setAttribute('data-swap-sale-price', 0);
        b.setAttribute('data-swap-price', it.price);
      }
      b.setAttribute('data-swap-product-id', it.parent_id);
      frag.appendChild(b);
    });

    if (items.length > MAX_SWATCHES) {
      var more = document.createElement('span');
      more.className = 'text-[11px] text-muted leading-none ms-0.5';
      more.textContent = '+' + (items.length - MAX_SWATCHES);
      frag.appendChild(more);
    }

    container.appendChild(frag);

    var firstSwatch = container.querySelector('.card-swatch');
    var mainEl = firstSwatch && cardImage(firstSwatch);
    var originalSrc = mainEl && mainEl.getAttribute('src');

    // Default to the first available variant: show its image + price up front.
    var def = container.querySelector('.card-swatch:not([disabled])');
    if (def) applySwatch(def);

    // Parent has a single image (no server-rendered hover image): hover to the
    // variant's second image, or back to the parent's own image.
    if (def && container.hasAttribute('data-hover-fallback')) {
      var altSrc = def.getAttribute('data-swap-alt');
      if (!altSrc && originalSrc && originalSrc !== def.getAttribute('data-swap-src')) altSrc = originalSrc;
      if (altSrc) addHoverImage(def, altSrc);
    }

    // Warm the browser cache with every variant image so clicking swaps instantly.
    preload(items);
  }

  // Inject the same .img-alt the template renders for multi-image products, so the
  // theme.css hover cross-fade applies.
  function addHoverImage(swatch, src) {
    var card = cardOf(swatch);
    var main = cardImage(swatch);
    if (!card.classList || card.querySelector('.img-alt') || !main || !main.parentNode) return;
    var alt = document.createElement('img');
    alt.src = src;
    alt.alt = '';
    alt.loading = 'lazy';
    alt.setAttribute('aria-hidden', 'true');
    alt.className = 'img-alt absolute inset-0 w-full h-full';
    alt.style.objectFit = main.style.objectFit || 'cover';
    main.parentNode.insertBefore(alt, main.nextSibling);
    card.classList.remove('no-alt');
  }

  function preload(items) {
    var run = function () {
      items.forEach(function (it) {
        if (it.large) { var im = new Image(); im.src = it.large; }
      });
    };
    if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 0);
  }

  function hydrate(container) {
    if (container.getAttribute('data-swatches-done') === '1') return;
    container.setAttribute('data-swatches-done', '1');
    var url = container.getAttribute('data-variant-src');
    if (!url) return;

    fetchVariants(url).then(function (items) {
      render(container, items);
    });
  }

  // ---- lazy trigger ---------------------------------------------------------

  function observeAll(root) {
    var nodes = (root || document).querySelectorAll('[data-variant-swatches]:not([data-swatches-done])');
    if (!nodes.length) return;

    if (!window.IntersectionObserver) {
      nodes.forEach(hydrate); // no IO support: just load them
      return;
    }
    nodes.forEach(function (el) { io.observe(el); });
  }

  var io = window.IntersectionObserver
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          io.unobserve(entry.target);
          hydrate(entry.target);
        });
      }, { rootMargin: '200px' })
    : null;

  // ---- click: swap card main image -----------------------------------------

  function activate(swatch) {
    var strip = swatch.parentElement;
    if (strip) {
      strip.querySelectorAll('.card-swatch').forEach(function (el) { el.style.boxShadow = ''; });
    }
    swatch.style.boxShadow = ACTIVE_RING;
  }

  // The swatch's own card. Slick clones duplicate cards and blank their element
  // ids, so global getElementById would hit the wrong (original) card. Scope
  // every lookup to this ancestor instead.
  function cardOf(swatch) {
    return (swatch.closest && swatch.closest('.product-card')) || document;
  }

  // Main product image inside the swatch's card. Prefer the id from
  // data-card-img (fast path, unique on non-cloned cards); fall back to the
  // first <img> in the card for clones whose ids were stripped.
  function cardImage(swatch) {
    var card = cardOf(swatch);
    var id = swatch.getAttribute('data-card-img');
    if (id) {
      var byId = card.querySelector && card.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(id) : id));
      if (byId) return byId;
    }
    return card.querySelector && card.querySelector('.aspect-\\[3\\/4\\] img, img');
  }

  // Swap the card's image + price to reflect the given swatch. Runs on both the
  // default selection (during render) and on click, so the shown price always
  // matches the active swatch — no stale base price you can't get back to.
  function applySwatch(swatch) {
    var card = cardOf(swatch);
    var src = swatch.getAttribute('data-swap-src');
    var salePrice = swatch.getAttribute('data-swap-sale-price');
    var price = swatch.getAttribute('data-swap-price');
    var img = cardImage(swatch);
    if (src && img && img.getAttribute('src') !== src) img.setAttribute('src', src);

    var priceEl = card.querySelector && card.querySelector('[data-price-card]');
    var saleEl = card.querySelector && card.querySelector('[data-sale-price-card]');
    // salePrice is the "0" string when there is no sale.
    if (salePrice && salePrice !== '0' && Number(salePrice) !== 0) {
      if (priceEl) priceEl.textContent = salePrice;
      if (saleEl) saleEl.textContent = price;
    } else {
      if (priceEl) priceEl.textContent = price;
      if (saleEl) saleEl.textContent = '';
    }
    activate(swatch);
  }

  document.addEventListener('click', function (e) {
    var swatch = e.target.closest && e.target.closest('.card-swatch');
    if (!swatch || swatch.disabled || swatch.classList.contains('card-swatch-disabled')) return;
    e.preventDefault();
    e.stopPropagation();
    var card = swatch.closest('.product-card');
    if (card) card.classList.add('swatch-picked');
    applySwatch(swatch);
  });

  // Detail-page color swatches live in assets/common/product-color-variants.js.

  // ---- init -----------------------------------------------------------------

  function init() {
    observeAll(document);
    // Sliders / load-more inject cards after load — pick up new containers.
    if (window.MutationObserver) {
      new MutationObserver(function () { observeAll(document); })
        .observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
