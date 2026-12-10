/* SPARK clone — cart page renderer + header count sync. */
(function () {
  'use strict';
  var STORE = window.SparkStore;
  if (!STORE) return;

  function imageUrl(item) {
    return item.image ? 'assets/img/' + item.image + '?v=20261210a' : '';
  }
  function money(cadCents) {
    return STORE.formatMoney(STORE.convert(cadCents));
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function syncHeaderCount() {
    var count = STORE.count();
    document.querySelectorAll('[data-js-cart-count], [data-cart-count], .cart-count, [data-cart-icon-bubble]').forEach(function (el) {
      if (el.matches('input')) return;
      el.textContent = count;
    });
    document.querySelectorAll('[data-js-cart-indicator]').forEach(function (el) {
      el.classList.toggle('visible', count > 0);
    });
    document.querySelectorAll('[data-cart-link]').forEach(function (el) {
      el.setAttribute('aria-label', 'Cart, ' + count + ' items');
    });
    try {
      document.dispatchEvent(new CustomEvent('cart:updated', { detail: { cart: STORE.shopifyCart() } }));
    } catch (e) {}
  }

  function itemMarkup(item) {
    var price = money(item.priceCad);
    var line = money(item.priceCad * item.quantity);
    var options = (item.options || []).map(function (option) {
      return '<p class="fs-body-base">' + esc(option.value) + '</p>';
    }).join('');
    return (
      '<div class="cart__item" data-spark-line="' + esc(item.variantId) + '">' +
      '<div class="cart__item-image-wrapper">' +
      '<a href="product-' + esc(item.handle) + '.html" class="cart__item-image-link">' +
      (imageUrl(item) ? '<div class="image js-enabled image--style-disabled cart__item-image"><img class="image__img" src="' + imageUrl(item) + '" alt="' + esc(item.title) + '"></div>' : '') +
      '</a></div>' +
      '<div class="cart__item-main"><div class="cart__item-details">' +
      '<a href="product-' + esc(item.handle) + '.html" class="cart__item-title ff-heading fs-heading-4-base">' + esc(item.title) + '</a>' +
      options +
      '<div class="cart__item-price fs-body-base">' + price + '</div>' +
      '</div>' +
      '<div class="cart__item-quantity"><div class="cart__item-qty-selector">' +
      '<button type="button" class="cart__item-button cart__item-button--minus" data-spark-qty="decrement" aria-label="Subtract product quantity"><span class="icon"><svg width="100%" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" d="M5 12h14"></path></svg></span></button>' +
      '<input type="number" value="' + item.quantity + '" min="0" aria-label="Quantity" data-spark-qty-input>' +
      '<button type="button" class="cart__item-button cart__item-button--plus" data-spark-qty="increment" aria-label="Add product quantity"><span class="icon"><svg width="100%" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M5 12h14"></path></svg></span></button>' +
      '</div><a class="cart-item__remove btn btn--text-link" href="#" data-spark-remove>Remove</a></div></div>' +
      '<div class="cart__item-total fs-body-base">' + line + '</div>' +
      '</div>'
    );
  }

  function renderCartPage() {
    var root = document.querySelector('[data-spark-cart-page]');
    if (!root) return;
    var items = STORE.items();
    var content = root.querySelector('[data-spark-cart-content]');
    if (!content) return;
    if (!items.length) {
      content.innerHTML =
        '<div class="cart__empty">' +
        '<p class="fs-body-base">Your cart is currently empty.</p>' +
        '<a class="link" href="shop.html">Continue shopping</a>' +
        '</div>';
      return;
    }
    var subtotal = items.reduce(function (sum, item) {
      return sum + item.priceCad * item.quantity;
    }, 0);
    var note = localStorage.getItem('spark_cart_note') || '';
    content.innerHTML =
      '<form action="#" method="post" data-spark-cart-form novalidate>' +
      '<div class="cart__form-header ff-meta fs-meta"><div class="cart__form-header-product">Product</div><div class="cart__form-header-quantity">Quantity</div><div class="cart__form-header-total">Total</div></div>' +
      '<div data-spark-cart-items>' + items.map(itemMarkup).join('') + '</div>' +
      '<div class="cart__footer">' +
      '<div class="cart__footer-left"><label for="CartSpecialInstructions" class="fs-body-base">Add a note to your order</label><textarea name="note" id="CartSpecialInstructions" class="input" data-spark-note>' + esc(note) + '</textarea><a class="link" href="shop.html">Continue shopping</a></div>' +
      '<div class="cart__footer-right"><p class="ff-heading fs-heading-4-base" data-spark-subtotal>' + money(subtotal) + '</p><p class="cart__footer-tax-note">Taxes and shipping calculated at checkout</p>' +
      '<div class="cart__footer-actions"><a href="checkout.html" class="btn btn--primary btn--small btn--medium-ns">Check out</a></div></div>' +
      '</div></form>';
  }

  function rerender() {
    renderCartPage();
    if (window.SparkI18n && document.documentElement.lang === 'ar') window.SparkI18n.apply();
    syncHeaderCount();
  }

  document.addEventListener('click', function (event) {
    var qtyBtn = event.target.closest('[data-spark-qty]');
    if (qtyBtn) {
      event.preventDefault();
      var line = qtyBtn.closest('[data-spark-line]');
      if (!line) return;
      var variantId = line.getAttribute('data-spark-line');
      var item = STORE.items().find(function (i) { return String(i.variantId) === String(variantId); });
      if (!item) return;
      var next = qtyBtn.getAttribute('data-spark-qty') === 'increment' ? item.quantity + 1 : Math.max(0, item.quantity - 1);
      STORE.updateItem(variantId, next);
      rerender();
      return;
    }
    var remove = event.target.closest('[data-spark-remove]');
    if (remove) {
      event.preventDefault();
      var wrap = remove.closest('[data-spark-line]');
      if (wrap) {
        STORE.removeItem(wrap.getAttribute('data-spark-line'));
        rerender();
      }
    }
  });

  document.addEventListener('change', function (event) {
    var input = event.target.closest('[data-spark-qty-input]');
    if (!input) return;
    var line = input.closest('[data-spark-line]');
    if (!line) return;
    var qty = parseInt(input.value, 10);
    STORE.updateItem(line.getAttribute('data-spark-line'), isNaN(qty) ? 0 : qty);
    rerender();
  });

  document.addEventListener('input', function (event) {
    var note = event.target.closest('[data-spark-note]');
    if (note) localStorage.setItem('spark_cart_note', note.value);
  });

  document.addEventListener('DOMContentLoaded', function () {
    renderCartPage();
    if (window.SparkI18n && document.documentElement.lang === 'ar') window.SparkI18n.apply();
    syncHeaderCount();
    setTimeout(syncHeaderCount, 1200);
  });

  // Keep the header bubble correct when returning from a product page.
  window.addEventListener('pageshow', syncHeaderCount);
})();
