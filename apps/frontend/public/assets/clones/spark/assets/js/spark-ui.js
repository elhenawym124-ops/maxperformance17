/* SPARK clone — local UI behaviours (selectors, forms, quick add, sorting). */
(function () {
  'use strict';
  var STORE = window.SparkStore;
  if (!STORE) return;

  function money(cadCents) {
    return STORE.formatMoney(STORE.convert(cadCents));
  }

  // ---------- currency / language ----------
  function currencyLabel(c) {
    return {
      CAD: 'Canada (CAD $)',
      USD: 'United States (USD $)',
      EUR: 'France (EUR €)',
      EGP: 'Egypt (EGP ج.م)',
    }[c] || 'Canada (CAD $)';
  }
  function navigateLanguage(nextLang) {
    STORE.setLanguage(nextLang);
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('lang', nextLang === 'ar' ? 'ar' : 'en');
      window.location.href = url.toString();
    } catch (e) {
      window.location.reload();
    }
  }
  function syncSelectors() {
    var cur = STORE.getCurrency();
    var lang = STORE.getLanguage();
    document.querySelectorAll('[data-spark-currency]').forEach(function (select) {
      select.value = cur;
    });
    document.querySelectorAll('[data-spark-language]').forEach(function (select) {
      select.value = lang;
    });
    document.querySelectorAll('.spark-selector__flag').forEach(function (flag) {
      flag.className = 'spark-selector__flag flag-icon flag-icon-' + (cur === 'CAD' ? 'ca' : cur === 'USD' ? 'us' : cur === 'EUR' ? 'fr' : 'eg');
    });
  }
  document.addEventListener('change', function (event) {
    var currency = event.target.closest('[data-spark-currency]');
    if (currency) {
      STORE.setCurrency(currency.value);
      location.reload();
      return;
    }
    var language = event.target.closest('[data-spark-language]');
    if (language) {
      navigateLanguage(language.value);
    }
  });
  // drawer localization links
  document.addEventListener('click', function (event) {
    var locale = event.target.closest('[data-item="locale"]');
    if (locale) {
      event.preventDefault();
      navigateLanguage(locale.getAttribute('data-value'));
      return;
    }
    var currency = event.target.closest('[data-item="currency"]');
    if (currency) {
      event.preventDefault();
      STORE.setCurrency(currency.getAttribute('data-value'));
      location.reload();
      return;
    }
    var parent = event.target.closest('[data-item="parent"]');
    if (parent && (parent.textContent || '').trim().indexOf('Language') !== -1) {
      // theme handles the submenu; nothing else to do
    }
  });

  // ---------- quick add: open the real product page ----------
  document.addEventListener(
    'click',
    function (event) {
      var btn = event.target.closest('[data-quick-add]');
      if (!btn) return;
      var handle = btn.getAttribute('data-quick-add');
      if (handle) {
        event.preventDefault();
        event.stopPropagation();
        window.location.href = 'product-' + handle + '.html';
      }
    },
    true,
  );

  // ---------- forms ----------
  function markSuccess(form, message) {
    var note = form.querySelector('[data-spark-form-note]');
    if (!note) {
      note = document.createElement('p');
      note.setAttribute('data-spark-form-note', '');
      note.style.marginTop = '12px';
      form.appendChild(note);
    }
    note.textContent = message;
  }
  document.addEventListener(
    'submit',
    function (event) {
      var form = event.target.closest('form');
      if (!form) return;
      if (form.matches('[data-spark-cart-form]')) return;
      if (form.querySelector('[data-spark-note]')) return;
      if (form.closest('[data-spark-cart-page]')) return;
      if (form.matches('[data-product-form], form[action="/cart/add"]')) return;
      if (form.matches('.selectors-form, .drawer-menu__form')) return;
      event.preventDefault();
      var isArabic = document.documentElement.lang === 'ar';
      if (form.closest('.popup')) {
        markSuccess(form, isArabic ? 'شكراً لاشتراكك!' : 'Thanks for subscribing!');
        setTimeout(function () {
          var popup = form.closest('.popup');
          if (popup) popup.classList.remove('visible', 'active');
        }, 1400);
        return;
      }
      if (form.querySelector('input[type="email"]')) {
        markSuccess(form, isArabic ? 'شكراً لاشتراكك!' : 'Thanks for subscribing!');
        return;
      }
      if (form.querySelector('textarea, input[name="contact[email]"]')) {
        markSuccess(form, isArabic ? 'تم إرسال رسالتك، وسنتواصل معك قريباً.' : 'Message sent. We will get back to you soon.');
        return;
      }
      if (form.matches('.quick-search__form, form[action="/search"]')) {
        event.preventDefault();
      }
    },
    true,
  );

  // ---------- collection filter + sort (client-side) ----------
  function initCollectionSort() {
    var grid =
      document.querySelector('.collection__products') ||
      document.querySelector('.product-grid') ||
      document.querySelector('[data-partial] .product-item')?.parentNode;
    if (!grid) return;
    var items = Array.prototype.slice.call(grid.querySelectorAll('.product-item'));
    if (!items.length) return;
    var byHandle = {};
    (STORE.catalog || []).forEach(function (p) {
      byHandle[p.handle] = p;
    });
    items.forEach(function (el) {
      var link = el.querySelector('a[href^="product-"]');
      var href = link ? link.getAttribute('href') : '';
      var handle = href.replace(/^product-/, '').replace(/\.html.*$/, '');
      var p = byHandle[handle];
      if (p) {
        el.setAttribute('data-spark-handle', handle);
        el.setAttribute('data-spark-type', String(p.type || '').toLowerCase());
        el.setAttribute('data-spark-price', String(p.cadPrice || 0));
      }
    });
    function applyCollectionChanges(sortOverride) {
      var panels = Array.prototype.slice.call(document.querySelectorAll('.filter-drawer__panel'));
      var activePanel = panels.find(function (p) {
        return p.classList.contains('active') || p.getAttribute('aria-hidden') === 'false';
      }) || document;
      var typeInputs = Array.prototype.slice.call(
        activePanel.querySelectorAll('input[name="filter.p.product_type"]:checked'),
      );
      var types = typeInputs.map(function (i) { return String(i.value).toLowerCase(); });
      var radio = activePanel.querySelector('input[type="radio"]:checked');
      var sortLabel = sortOverride || (radio ? String(radio.closest('label')?.textContent || '').trim().toLowerCase() : '');
      items.forEach(function (el) {
        var type = String(el.getAttribute('data-spark-type') || '').toLowerCase();
        var show = !types.length || types.indexOf(type) !== -1;
        el.style.display = show ? '' : 'none';
      });
      var visible = items.filter(function (el) { return el.style.display !== 'none'; });
      var sorted = visible.slice();
      if (sortLabel.indexOf('price, low to high') !== -1) {
        sorted.sort(function (a, b) { return (+a.getAttribute('data-spark-price') || 0) - (+b.getAttribute('data-spark-price') || 0); });
      } else if (sortLabel.indexOf('price, high to low') !== -1) {
        sorted.sort(function (a, b) { return (+b.getAttribute('data-spark-price') || 0) - (+a.getAttribute('data-spark-price') || 0); });
      } else if (sortLabel.indexOf('alphabetically, a-z') !== -1) {
        sorted.sort(function (a, b) { return (a.textContent || '').localeCompare(b.textContent || ''); });
      } else if (sortLabel.indexOf('alphabetically, z-a') !== -1) {
        sorted.sort(function (a, b) { return (b.textContent || '').localeCompare(a.textContent || ''); });
      }
      sorted.forEach(function (el) { grid.appendChild(el); });
      // Update the visible count line when present.
      document.querySelectorAll('p, span, div').forEach(function (el) {
        if (el.children.length === 0 && /viewing\s+\d+-\d+\s+of\s+\d+\s+products/i.test(el.textContent || '')) {
          el.textContent = (document.documentElement.lang === 'ar' ? 'تعرض ' : "You're viewing ") + '1-' + visible.length + (document.documentElement.lang === 'ar' ? ' من ' + items.length + ' منتجاً' : ' of ' + items.length + ' products');
        }
      });
    }
    document.addEventListener(
      'click',
      function (event) {
        // Sort radio: apply immediately and keep the theme from submitting/navigating.
        var label = event.target.closest('.filter-drawer__panel.active label');
        if (label) {
          var radio = label.querySelector('input[type="radio"][name="sort_by"]');
          if (radio) {
            event.preventDefault();
            event.stopPropagation();
            applyCollectionChanges(String(label.textContent || '').trim().toLowerCase());
            var sortClose = document.querySelector('.filter-drawer__panel.active .filter-drawer__close');
            if (sortClose) sortClose.click();
            return;
          }
        }
        var applyBtn = event.target.closest('.filter-drawer__button-apply');
        if (!applyBtn) return;
        event.preventDefault();
        event.stopPropagation();
        applyCollectionChanges();
        var close = document.querySelector('.filter-drawer__close');
        if (close) close.click();
      },
      true,
    );
    // Keep filter checkboxes from triggering a server-side form submit.
    document.addEventListener(
      'change',
      function (event) {
        if (event.target.matches('.filter-drawer input[type="checkbox"]')) {
          event.stopPropagation();
        }
      },
      true,
    );
  }

  // ---------- collection card search ----------
  document.addEventListener('DOMContentLoaded', function () {
    syncSelectors();
    initCollectionSort();
    // Update visible prices on static grids when the currency changes (page reload handles this).
    document.querySelectorAll('.product-item__price, [data-price]').forEach(function (el) {
      if (el.hasAttribute('data-spark-price')) return;
      var text = el.textContent.trim();
      var match = text.match(/([\d][\d.,]*)/);
      if (!match) return;
      var raw = match[1];
      var lastComma = raw.lastIndexOf(',');
      var lastDot = raw.lastIndexOf('.');
      if (lastComma > lastDot) raw = raw.replace(/\./g, '').replace(',', '.');
      else raw = raw.replace(/,/g, '');
      var amount = parseFloat(raw);
      if (isNaN(amount)) return;
      el.setAttribute('data-spark-price', String(Math.round(amount * 100)));
      el.textContent = money(Math.round(amount * 100));
    });
  });

  window.SparkUI = { syncSelectors: syncSelectors, money: money };
})();
