function addToCartAnimation(cartEl, imgEl) {
  if (!imgEl || !cartEl) return;

  // Support both jQuery objects and native elements
  if (cartEl.jquery) cartEl = cartEl[0];
  if (imgEl.jquery) imgEl = imgEl[0];

  const isRtl = document.documentElement.dir === "rtl";
  const imgRect = imgEl.getBoundingClientRect();
  const cartRect = cartEl.getBoundingClientRect();

  const imgClone = imgEl.cloneNode(true);
  imgClone.style.cssText = `
        position: fixed;
        top: ${imgRect.top}px;
        ${isRtl ? "right" : "left"}: ${isRtl ? window.innerWidth - imgRect.right : imgRect.left}px;
        width: 150px;
        height: 150px;
        opacity: 0.5;
        z-index: 100;
        pointer-events: none;
    `;
  document.body.appendChild(imgClone);

  const targetX = isRtl
    ? window.innerWidth - cartRect.right + 10
    : cartRect.left + 10;
  const targetY = cartRect.top + 10;

  const animation = imgClone.animate(
    [
      { transform: "scale(1)", opacity: 0.5 },
      { transform: "scale(0.5)", opacity: 0.3, offset: 0.7 },
      { transform: "scale(0)", opacity: 0 },
    ],
    {
      duration: 1000,
      easing: "cubic-bezier(0.42, 0, 0.58, 1)",
    },
  );

  imgClone.animate(
    [
      {
        top: `${imgRect.top}px`,
        [isRtl ? "right" : "left"]:
          `${isRtl ? window.innerWidth - imgRect.right : imgRect.left}px`,
      },
      { top: `${targetY}px`, [isRtl ? "right" : "left"]: `${targetX}px` },
    ],
    {
      duration: 1000,
      easing: "cubic-bezier(0.42, 0, 0.58, 1)",
    },
  );

  animation.onfinish = () => imgClone.remove();
}

function layanEsc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function fetchCart() {
  zid.cart.get({ showErrorNotification: true }).then(function (response) {
    window.zidLastCart = response;  // for the view_cart tracking below
    if (!response) return;
    if (response.id) {
      setCartTotalAndBadge(response);
      displayActivePaymentSessionBar(response);
    }
    setCartSidebarProducts(response);
  });
}

function displayActivePaymentSessionBar(cart) {
  if (cart && cart.is_reserved) {
    $(".payment-session-bar").removeClass("hidden");
  }
}

function setCartSidebarProducts(cart) {
  const $products = $("#cart-items-list");
  const $cartButtons = $("#cart-footer"); // footer contains buttons

  var cartNumber = window._("cart_count");
  var DiscountCartText = window._("discount_cart_sidebar");

  const $cartEmpty = $("#empty-cart");
  const $cartTotal = $("#cart-subtotal");
  const $cartTotalDiscount = $("#cart-discount"); // ⚠️ make sure this exists in HTML
  const $cartTotalSubTotalDiscount = $("#discount-sub-total"); // ⚠️ make sure this exists in HTML
  const $cartCount = $("#cart-sidebar .cart-count"); // ⚠️ add this in header if needed

  var discountValue = 0;

  // Reset
  $products.html("");
  $cartTotal.html("");
  $cartCount.html("");

  // Cart count
  var qty = cart.cart_items_quantity ?? cart.products_count ?? 0;
  $cartCount.removeClass("hidden").html(qty ? "(" + qty + ")" : "");

  // Empty vs Filled حالت
  if (cart.cart_items_quantity === 0 || cart.products_count === 0) {
    $products.addClass("hidden");
    $cartButtons.addClass("hidden");
    $cartTotalDiscount.addClass("hidden");
    $cartTotalSubTotalDiscount.addClass("hidden");
    $cartEmpty.removeClass("hidden");
  } else {
    $products.removeClass("hidden");
    $cartEmpty.addClass("hidden");
    $cartTotalDiscount.addClass("hidden");
    $cartTotalSubTotalDiscount.addClass("hidden");
    $cartButtons.removeClass("hidden");
  }
  (cart.products || []).forEach((product, index) => {
    if (product.quantity === 0) return;

    if (product.total_before) {
      discountValue += product.total_before - product.total;
    }

    const productImage =
      product.images && product.images.length > 0 && product.images[0].thumbs
        ? product.images[0].thumbs.small
        : "";
    const url = layanEsc(product.url), name = layanEsc(product.name);

    const ic = window.layanIcon || function () { return ""; };
    const $productElement = $(`
    <div id="product-cart-${product.id}" class="cart-item flex gap-4 py-5" style="animation-delay: ${index * 0.06}s">
      <a href="${url}" class="shrink-0">${productImage ? `<img src="${layanEsc(productImage)}" alt="${name}" class="w-20 h-24 rounded-xl object-cover bg-shell">` : `<span class="block w-20 h-24 rounded-xl bg-shell"></span>`}</a>
      <div class="flex-1 min-w-0">
        <div class="flex justify-between gap-2">
          <a href="${url}" class="font-medium text-sm line-clamp-2">${name}</a>
          <button type="button" onclick="event.stopPropagation(); removeFromCart(event, '${product.id}')"
            aria-label="${window._('Remove from cart')}"
            class="delete-action-${product.id} shrink-0 w-7 h-7 -mt-1 -me-1 flex items-center justify-center text-muted hover:text-ink">
            <span class="cart-remove-spinner force-hidden w-4 h-4 rounded-full border-2 border-line border-t-ink animate-spin"></span>
            <span class="cart-remove-icon">${ic('close', 'w-4 h-4')}</span>
          </button>
        </div>
        ${product.options && product.options.length ? `<p class="text-xs text-muted mt-1">${product.options.map(o => layanEsc((o.name ? o.name + ': ' : '') + (o.value || ''))).join(' · ')}</p>` : ''}
        <div class="flex items-center justify-between mt-3">
          <div class="flex items-center border border-line rounded-full h-8">
            <button type="button" onclick="updateQuantity('${product.id}', ${product.quantity - 1})" aria-label="${window._('Decrease')}" class="w-8 h-8 flex justify-center items-center min-action-${product.id}">${ic('minus', 'w-3.5 h-3.5')}</button>
            <span class="w-6 text-center text-sm">${product.quantity}</span>
            <button type="button" onclick="updateQuantity('${product.id}', ${product.quantity + 1})" aria-label="${window._('Increase')}" class="w-8 h-8 flex justify-center items-center max-action-${product.id}">${ic('plus', 'w-3.5 h-3.5')}</button>
          </div>
          <span class="text-sm font-semibold text-end">
            ${product.total_before_string ? `<span class="block text-xs text-muted line-through font-normal">${product.total_before_string}</span>` : ''}
            ${product.total_string}
          </span>
        </div>
      </div>
    </div>
  `);

    $products.append($productElement);
  });
  const $cartSubtotalLabel = $("#cart-footer [data-subtotal-label]");
  const $cartSubtotalDiscountLabel = $("#cart-footer [data-discount-label]");

  // subtotal
  if (cart?.total?.title) $cartSubtotalLabel.text(cart.total.title);
  $cartTotal.text(cart?.total?.value_string || "");
  updateFreeShippingBar(cart);

  // discount
  if (discountValue > 0) {
    $cartTotalSubTotalDiscount.removeClass("hidden");
    $cartSubtotalDiscountLabel.text(DiscountCartText);
    $cartTotalDiscount.removeClass("hidden").html(`
      <span class="text-primary-700 font-semibold">
        ${discountValue.toFixed(2)} ${cart.currency?.cart_currency?.code || ""}
      </span>
    `);
  } else {
    $cartTotalSubTotalDiscount.addClass("hidden");
    $cartTotalDiscount.addClass("hidden").html("");
  }
}

function updateFreeShippingBar(cart) {
  var box = document.getElementById("cart-free-shipping");
  if (!box) return;
  var threshold = parseFloat(box.dataset.threshold) || 0;
  var total = parseFloat(cart && cart.total && cart.total.value);
  var qty = (cart && (cart.cart_items_quantity ?? cart.products_count)) || 0;
  if (!threshold || isNaN(total) || !qty) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  var text = box.querySelector("[data-fs-text]");
  var bar = box.querySelector("[data-fs-bar]");
  var left = Math.max(0, threshold - total);
  bar.style.width = Math.min(100, (total / threshold) * 100) + "%";
  var code = (cart.currency && cart.currency.cart_currency && cart.currency.cart_currency.code) || "";
  text.textContent = left > 0
    ? text.dataset.left.replace("%s", left.toFixed(2).replace(/\.00$/, "") + " " + code)
    : text.dataset.done;
}

window.removeFromCart = async (event, cart_product_id) => {
  event.preventDefault();
  $(`.min-action-${cart_product_id}`).prop('disabled', true).addClass('opacity-50 cursor-not-allowed');
  $(`.max-action-${cart_product_id}`).prop('disabled', true).addClass('opacity-50 cursor-not-allowed');
  // check if the product is still present in the cart
  const cartProductElement = document.querySelector(
    `#product-cart-${cart_product_id}`,
  );
  if (!cartProductElement) {
    fetchCart();  // already gone — just resync the drawer
    return;
  }

  const progressElement = document.querySelector(
    `#product-cart-${cart_product_id} .cart-remove-spinner`,
  );
  if (!progressElement) {
    return;
  }
  if (!progressElement.classList.contains("force-hidden")) {
    return;
  }
  const TrashIconElement = document.querySelector(
    `#product-cart-${cart_product_id} .cart-remove-icon`,
  );
  TrashIconElement.classList.add("force-hidden");
  progressElement.classList.remove("force-hidden");

  try {
    const response = await zid.cart.removeProduct(
      { product_id: cart_product_id },
      { showErrorNotification: true },
    );

    if (response) {
      const cartProductElement = document.querySelector(
        `#product-cart-${cart_product_id}`,
      );

      cartProductElement.remove();

      const cartProductElements = document.querySelectorAll(
        "[id^=product-cart-]",
      );
      if (cartProductElements.length <= 0) {
        const $cartEmpty = $("#empty-cart");
        const $cartTotal = $("#cart-footer"); // whole footer (contains subtotal + buttons)
        const $cartButtons = $("#cart-footer");
        const $cartCount = $("#cart-sidebar .cart-count");
        $cartButtons.addClass("hidden");
        $cartEmpty.removeClass("hidden");
        $cartTotal.addClass("hidden");
        $cartCount.addClass("hidden");
        $(".cart-badge").addClass("hidden");
        setTimeout(() => {
          fetchCart();
        }, 500);
        return;
      }
      setCartBadge(cartProductElements.length);

      // const cartSpinnerElement = document.querySelector('#offcanvasCart .js-cart-spinner');
      const cartProductsElement = document.querySelector(
        "#cart-items-list .cart-item",
      );

      if (progressElement) {
        progressElement.classList.add("force-hidden");
        cartProductsElement.classList.add("opacity-50");
        TrashIconElement.classList.remove("force-hidden");
      }

      setTimeout(() => {
        // cartSpinnerElement.classList.add('hidden');
        cartProductsElement.classList.remove("opacity-50");
        fetchCart();
      }, 500);

      window.zid?.toaster?.showSuccess(window._("remove_product_successfully"));
    } else {
      window.zid?.toaster?.showError(window._("remove_product_error"));
    }
  } catch (err) {
    window.zid?.toaster?.showError(window._("remove_product_error"));
  } finally {
    TrashIconElement.classList.remove("force-hidden");
    progressElement.classList.add("force-hidden");
  }
};

function productCartAddToCart(elm, product_id, quantity = 1, parent = false) {
  if (!$(".add-to-cart-progress", elm).hasClass("!hidden")) return;

  $(".add-to-cart-progress", elm).removeClass("!hidden");

  addToCart(product_id, 1, function () {
    if (elm) {
      var getParentDiv = $(elm).parent().parent().parent();
      if (parent) {
        getParentDiv = $(elm).parent().parent().parent().parent();
      }
      var image = $("#product-card-img-" + product_id, getParentDiv);
      var cart = $(".a-shopping-cart");
      addToCartAnimation(cart, image);
    }
  }).finally(function () {
    $(".add-to-cart-progress", elm).addClass("!hidden");
  });
}

function addToCart(product_id, quantity, onCompleted) {
  return Promise.resolve(zid.cart
    .addProduct(
      {
        product_id: product_id,
        quantity: quantity,
      },
      { showErrorNotification: true },
    )
    .then(function (response) {
      if (response) {
        setCartTotalAndBadge(response);
        window.zid?.toaster?.showSuccess(window._("add_to_cart"));
        fetchCart();

        if (onCompleted) {
          onCompleted();
        }
      }
    })).catch(function () {});  // Zid already shows the error (showErrorNotification)
}

function updateQuantity(product_id, quantity, onCompleted) {
  $(`.min-action-${product_id}`).prop('disabled', true).addClass('opacity-50 cursor-not-allowed');
  $(`.max-action-${product_id}`).prop('disabled', true).addClass('opacity-50 cursor-not-allowed');
  $(`.delete-action-${product_id}`).prop('disabled', true).addClass('opacity-50 cursor-not-allowed');
  zid.cart
    .updateProduct(
      {
        product_id: product_id,
        quantity: quantity,
      },
      { showErrorNotification: true },
    )
    .then(function (response) {
      if (response) {
        setCartTotalAndBadge(response);
        window.zid?.toaster?.showSuccess(window._("update_to_cart"));
        fetchCart();
        if (onCompleted) {
          onCompleted();
        }
      }
    })
    .catch(function () {})
    .finally(function () {
      $(`.min-action-${product_id}, .max-action-${product_id}, .delete-action-${product_id}`)
        .prop('disabled', false).removeClass('opacity-50 cursor-not-allowed');
    });
}

function setCartTotalAndBadge(cart) {
  setCartBadge(cart.cart_items_quantity ?? cart.products_count);
}

function setCartBadge(badge) {
  var cartNumber = window._("cart_count");
  if (badge > 0) {
    $(".cart-badge").removeClass("hidden").html(badge);
  } else {
    $(".cart-badge").addClass("hidden");
  }
}

$("#search-input").on("keyup", function (e) {
  if (e.key === "Enter" || e.keyCode === 13) {
    window.location.href = "/products?q=" + encodeURIComponent(this.value);
  }
});

document.addEventListener("DOMContentLoaded", function () {
  fetchCart();
  if (window.customerAuthState && window.customerAuthState.isAuthenticated) {
    fetchWishlist();
  }
});

function handleGiftCardClick() {
  if (!window.customerAuthState || !window.customerAuthState.isAuthenticated) {
    handleLoginAction("", false);
    return;
  }

  if (
    window.gift_dialog &&
    window.gift_dialog.open &&
    typeof window.gift_dialog.open === "function"
  ) {
    window.gift_dialog.open();
  }
}

function layanSafePath(to) {
  try {
    var u = new URL(to, window.location.origin);
    return u.origin === window.location.origin ? u.pathname + u.search + u.hash : null;
  } catch (e) { return null; }
}

function handleLoginAction(redirectTo = "", addToUrl = true) {
  if (window.customerAuthState && window.customerAuthState.isAuthenticated) {
    // Logged in since the page loaded (auth dialog, no refresh): buttons rendered for guests still call this —
    // go where they wanted instead of doing nothing.
    var safeTo = redirectTo && layanSafePath(redirectTo);
    if (safeTo) window.location.href = safeTo;
    return;
  }
  window.pendingCheckout = false;
  // remembered in memory too: the auth dialog may rewrite the URL and drop ?redirect_to
  window.layanPendingRedirect = redirectTo || "";

  if (
    window.auth_dialog &&
    window.auth_dialog.open &&
    typeof window.auth_dialog.open === "function"
  ) {
    // Close any open Layan drawer (cart, mobile menu) first — it and its overlay sit above the auth dialog.
    if (window.layanDrawer) window.layanDrawer.close();

    document.body.style.overflow = "";
    if (redirectTo && addToUrl) {
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.set("redirect_to", redirectTo);
      window.history.replaceState({}, "", currentUrl.toString());
    }

    window.auth_dialog.open();
  } else {
    const redirectUrl = redirectTo
      ? `/auth/login?redirect_to=${encodeURIComponent(redirectTo)}`
      : "/auth/login";
    window.location.href = redirectUrl;
  }
}

/* Wishlist state lives on .add-to-wishlist[data-product-wishlist-id] as .is-active (Layan card / PDP markup). */
function setWishlistState(productId, active) {
  document
    .querySelectorAll(`.add-to-wishlist[data-product-wishlist-id="${productId}"]`)
    .forEach(function (container) {
      container.classList.toggle("is-active", !!active);
      container.classList.remove("is-loading");
      var btn = container.querySelector(".wishlist-btn");
      if (btn) btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
}

function fillWishlistItems(items) {
  items.forEach(function (product) {
    setWishlistState(product.id, true);
  });
}

function updateUIAfterLogin(customer) {
  const urlParams = new URLSearchParams(window.location.search);
  const redirectTo = urlParams.get("redirect_to") || window.layanPendingRedirect;

  var safeRedirect = redirectTo ? layanSafePath(redirectTo) : null;  // same-site paths only (no javascript:/other hosts)
  if (safeRedirect) {
    window.isRedirecting = true;
    window.location.href = safeRedirect;
    return;
  }

  if (window.loginFromLoyalty) {
    location.reload();
    return;
  }

  const loyaltySection = document.querySelector(".loyalty-points-section");
  if (
    loyaltySection &&
    !loyaltySection.classList.contains("loyalty-points-section-d-none")
  ) {
    location.reload();
    return;
  }

  if (window.customerAuthState) {
    window.customerAuthState.isAuthenticated = true;
    window.customerAuthState.isGuest = false;
  }

  window.customer = customer;

  document.dispatchEvent(
    new CustomEvent("zid-customer-fetched", {
      detail: { customer: customer },
    }),
  );

  const loginBtn = $("#login-btn");
  const helloBtn = $("#hello-btn");
  const loginBtnMobile = $("#login-btn-mobile");
  const helloBtnMobile = $("#hello-btn-mobile");
  const greetingMobile = document.getElementById("customer-greeting-mobile");
  if (customer && customer.name) {
    helloBtn.removeClass("hidden");
    loginBtn.addClass("hidden");
    if (window.layanSetMobileCustomer) window.layanSetMobileCustomer(customer.name);
    else {
      helloBtnMobile.removeClass("force-hidden hidden");
      loginBtnMobile.addClass("force-hidden");
      if (greetingMobile) greetingMobile.textContent = customer.name;
    }
  }

  if (typeof fetchCart === "function") {
    fetchCart();
  }

  // Fetch wishlist and update button states
  fetchWishlist();
}

/* Checkout links (cart drawer, cart page): a guest click opens Zid's auth dialog; remember it so a
   successful login continues to checkout. After an in-page login, force a real navigation so the
   stale guest interception doesn't reopen the dialog. Capture phase runs before Zid's handlers. */
window.addEventListener(
  "click",
  function (e) {
    var link = e.target.closest && e.target.closest('a[href="/checkout"]');
    if (!link) return;
    if (window.customerAuthState && window.customerAuthState.isAuthenticated) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.location.href = "/checkout";
    } else {
      window.pendingCheckout = true;
    }
  },
  true,
);

window.addEventListener("vitrin:auth:success", async (event) => {
  if (window.pendingCheckout) {
    window.isRedirecting = true;
    window.location.href = "/checkout";
    return;
  }
  if (window.zid?.account?.get) {
    try {
      const customerData = await window.zid.account.get();
      if (customerData) {
        // Update UI without reload
        updateUIAfterLogin(customerData);
        return;
      }
    } catch (error) {
      console.error("Failed to fetch customer data:", error);
    }
  }

  // Fallback to page reload if zid account get fails
  window.location.reload();
});

function addToWishlist(elm, productId) {
  if (!window.customerAuthState || !window.customerAuthState.isAuthenticated) {
    handleLoginAction("", false);
    return;
  }
  const container = $(elm).closest(".add-to-wishlist");
  if (container.hasClass("is-loading")) return;
  if (container.hasClass("is-active")) {
    return removeFromWishlist(elm, productId);
  }
  container.addClass("is-loading");

  zid.account
    .addToWishlists({ product_ids: [productId] }, { showErrorNotification: true })
    .then((response) => {
      setWishlistState(productId, !!response);
      if (response) window.zid?.toaster?.showSuccess(window._("add_to_wishlist"));
    })
    .catch((error) => {
      console.error("Failed to add to wishlist:", error);
      container.removeClass("is-loading");
    });
}

function removeFromWishlist(elm, productId) {
  const container = $(elm).closest(".add-to-wishlist");
  container.addClass("is-loading");

  zid.account
    .removeFromWishlist(productId, { showErrorNotification: true })
    .then(() => {
      setWishlistState(productId, false);
      window.zid?.toaster?.showSuccess(window._("remove_to_wishlist"));
    })
    .catch((error) => {
      console.error("Failed to remove from wishlist:", error);
      container.removeClass("is-loading");
    });
}

function fetchWishlist() {
  if (window.zid?.account?.wishlists) {
    window.zid.account
      .wishlists()
      .then((wishlistResponse) => {
        let wishlistProductIds = [];
        if (wishlistResponse && Array.isArray(wishlistResponse.results)) {
          wishlistProductIds = wishlistResponse.results.map((item) => item.id);
        } else if (Array.isArray(wishlistResponse)) {
          wishlistProductIds = wishlistResponse;
        }
        document.querySelectorAll(".add-to-wishlist").forEach((container) => {
          const productId = container.getAttribute("data-product-wishlist-id");
          if (productId) setWishlistState(productId, wishlistProductIds.includes(productId));
        });
      })
      .catch((error) => {
        console.error("Failed to fetch wishlist:", error);
      });
  }
}

function hideAnnouncementBar() {
  $(".announcement-bar").addClass("hidden");
}

function onProductClick(event, el) {
  event.preventDefault();
  const product = JSON.parse(el.dataset.product);
  const listName = el.dataset.listName;
  const listId = el.dataset.listId;
  const index = Number(el.dataset.index);

  window.zidTracking?.sendGaSelectItemEvent({
    product: product,
    listName: listName,
    listId: listId,
    index: index,
  });

  // Navigate to product page
  window.location.href = "/p/" + product.slug;
}

function initCountdowns() {
  document.querySelectorAll("[data-countdown]").forEach(function (el) {
    const target = new Date(el.dataset.countdown).getTime();
    if (isNaN(target)) return;

    const days = el.querySelector("[data-countdown-days]");
    const hours = el.querySelector("[data-countdown-hours]");
    const mins = el.querySelector("[data-countdown-mins]");
    const secs = el.querySelector("[data-countdown-secs]");

    let timer = null;
    const tick = function () {
      const diff = target - Date.now();
      if (diff <= 0) {
        el.style.display = "none";
        clearInterval(timer);
        return;
      }
      if (days)
        days.textContent = String(Math.floor(diff / 86400000)).padStart(2, "0");
      if (hours)
        hours.textContent = String(
          Math.floor((diff % 86400000) / 3600000),
        ).padStart(2, "0");
      if (mins)
        mins.textContent = String(
          Math.floor((diff % 3600000) / 60000),
        ).padStart(2, "0");
      if (secs)
        secs.textContent = String(Math.floor((diff % 60000) / 1000)).padStart(
          2,
          "0",
        );
    };

    tick();
    timer = setInterval(tick, 1000);
  });
}
$(window).on("load", function () {
  if (window.checkout_dialog) {
    $(".btn-buy-now").removeClass("hidden");
  }
});
document.addEventListener("DOMContentLoaded", initCountdowns);

/* Zid analytics (docs.zid.sa "Events"): send view_cart when the cart drawer opens. Zid sends it itself on the /cart
   page, so skip it there. The drawer's open marker is watched, so every way of opening it counts. */
(function () {
  if (/\/cart\/?$/.test(location.pathname) || document.querySelector('.template_for_cart_products_list, [data-template="cart_page"]') || !('MutationObserver' in window)) return;
  var drawers = document.querySelectorAll('#cart-sidebar, #offcanvasCart, .cart-sidebar');
  function isOpen(el) {
    return el.classList.contains('active') || el.classList.contains('open') || el.classList.contains('translate-x-0') ||
      el.getAttribute('data-state') === 'open' || el.getAttribute('aria-hidden') === 'false';
  }
  function send(cart) {
    if (cart && window.zidTracking && window.zidTracking.sendGaCartDetailViewedEvent) window.zidTracking.sendGaCartDetailViewedEvent({ cart: cart });
  }
  Array.prototype.forEach.call(drawers, function (el) {
    var open = isOpen(el);
    new MutationObserver(function () {
      var now = isOpen(el);
      if (now && !open) {
        if (window.zidLastCart) send(window.zidLastCart);
        else if (window.zid && window.zid.cart) window.zid.cart.get().then(send).catch(function () {});
      }
      open = now;
    }).observe(el, { attributes: true, attributeFilter: ['class', 'data-state', 'aria-hidden'] });
  });
})();
