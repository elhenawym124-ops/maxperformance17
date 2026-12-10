
(function () {
  'use strict';

  var COLOR_OPTION_KEYWORDS = ['الالوان', 'اللون', 'الوان', 'لون', 'color', 'colors', 'colour', 'colours'];

  // ---- Helpers ----------------------------------------------------------------

  function normalize(name) {
    if (!name) return '';
    return String(name)
      .trim()
      .toLowerCase()
      .replace(/[ً-ٰٟ]/g, '') // Arabic diacritics
      .replace(/[أإآٱ]/g, 'ا') // أ إ آ ٱ -> ا
      .replace(/ة/g, 'ه') // ة -> ه
      .replace(/\s+/g, ' ');
  }

  function pickImageUrl(image) {
    if (!image) return '';
    return image.small || image.thumbnail || image.medium || image.large || image.full_size || '';
  }

  // Build: normalized attribute value -> small variant image (for the swatch).
  function buildVariantImageMap() {
    var map = {};
    var product = window.productObj || window.productObject;
    if (!product || !Array.isArray(product.variants)) return map;

    product.variants.forEach(function (variant) {
      var img = pickImageUrl(variant && variant.main_image && variant.main_image.image)
        || pickImageUrl(variant && variant.images && variant.images[0] && variant.images[0].image);
      if (!img) return;

      ((variant && variant.attributes) || []).forEach(function (attr) {
        if (attr && attr.value) map[normalize(attr.value)] = img;
      });
    });
    return map;
  }

  // Full-size image lookup for the hero cover swap.
  function buildVariantHeroMap() {
    var map = {};
    var product = window.productObj || window.productObject;
    if (!product || !Array.isArray(product.variants)) return map;

    product.variants.forEach(function (variant) {
      var image = (variant && variant.main_image && variant.main_image.image)
        || (variant && variant.images && variant.images[0] && variant.images[0].image);
      var url = image && (image.full_size || image.large);
      if (!url) return;
      ((variant && variant.attributes) || []).forEach(function (attr) {
        if (attr && attr.value) map[normalize(attr.value)] = url;
      });
    });
    return map;
  }

  function isVariantAvailable(variant) {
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

  // Build: normalized attribute value -> is that color in stock in any variant.
  function buildAvailabilityMap() {
    var map = {};
    var product = window.productObj || window.productObject;
    if (!product || !Array.isArray(product.variants)) return map;

    product.variants.forEach(function (variant) {
      var avail = isVariantAvailable(variant);
      ((variant && variant.attributes) || []).forEach(function (attr) {
        if (attr && attr.value) {
          var k = normalize(attr.value);
          map[k] = Boolean(map[k]) || avail; // available if ANY same-color variant is
        }
      });
    });
    return map;
  }

  // Only color-typed options get swatches: the option name/label must match a
  // color keyword. Non-color options (size, etc.) are left as plain text.
  function isColorOption(ul) {
    var name = normalize(ul.getAttribute('name') || '');
    var labelEl = ul.closest('.form-group') && ul.closest('.form-group').querySelector('label');
    var label = labelEl ? normalize(labelEl.textContent) : '';

    return COLOR_OPTION_KEYWORDS.some(function (kw) {
      var n = normalize(kw);
      return name.indexOf(n) !== -1 || label.indexOf(n) !== -1;
    });
  }

  // ---- Rendering --------------------------------------------------------------

  function enhance() {
    var container = document.getElementById('product-variants-options');
    if (!container) return;

    var variantImageMap = buildVariantImageMap();
    var availabilityMap = buildAvailabilityMap();
    var uls = container.querySelectorAll('.form-group ul');

    uls.forEach(function (ul) {
      // Layan renders Zid "color" / "icon" choice types as real swatches; only mark sold-out values there.
      if (ul.querySelector('.product-options__item--color, .product-options__item--icon')) {
        ul.querySelectorAll('li[value]').forEach(function (li) {
          if (availabilityMap[normalize(li.getAttribute('value'))] === false) li.classList.add('swatch-oos');
        });
        return;
      }
      if (!isColorOption(ul)) return;
      ul.classList.add('ul-colors-enhanced');

      ul.querySelectorAll('li[value]').forEach(function (li) {
        if (li.getAttribute('data-swatch-done') === '1') return;

        var value = li.getAttribute('value');
        var img = variantImageMap[normalize(value)];
        if (!img) return; // no image yet — leave the text li as-is

        li.setAttribute('data-swatch-done', '1');
        li.setAttribute('title', value);

        // Out of stock: dim, grey, strike, not selectable.
        if (availabilityMap[normalize(value)] === false) li.classList.add('swatch-oos');

        // Show the variant name as a small label under the swatch.
        var span = li.querySelector('span');
        if (span) span.classList.add('swatch-label');

        var swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.style.backgroundImage = 'url("' + img + '")';
        li.insertBefore(swatch, li.firstChild);
      });
    });
  }



  // ---- Init -------------------------------------------------------------------

  function run() {
    enhance();
  }

  function init() {
    run();

    var container = document.getElementById('product-variants-options');
    if (container && window.MutationObserver) {
      // Zid may re-render the options list; re-apply swatches when it does.
      var observer = new MutationObserver(function () { run(); });
      observer.observe(container, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
