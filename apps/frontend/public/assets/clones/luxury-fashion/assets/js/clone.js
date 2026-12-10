/* Luxury Fashion demo clone — cart, search, product interactions */
(function () {
  "use strict";

  var BASE = /\/(products|collections|pages)\//.test(window.location.pathname) ? "../" : "";
  var CART_KEY = "lf_cart_v1";
  var FREE_SHIPPING = 4999;

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function money(n) {
    n = Math.round(Number(n) || 0);
    return n.toLocaleString("en-US") + " EGP";
  }
  function priceOf(text) {
    var m = String(text || "").replace(/,/g, "").match(/[\d.]+/);
    return m ? Math.round(parseFloat(m[0])) : 0;
  }
  function assetPath(src) {
    if (!src) return "";
    try {
      var u = new URL(src, window.location.href);
      return u.pathname;
    } catch (e) {
      return src;
    }
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------------- cart state ---------------- */
  var cart = [];
  try {
    cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    if (!Array.isArray(cart)) cart = [];
  } catch (e) {
    cart = [];
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (e) {}
  }
  function cartCount() {
    return cart.reduce(function (n, i) {
      return n + (Number(i.qty) || 0);
    }, 0);
  }
  function cartTotal() {
    return cart.reduce(function (n, i) {
      return n + (Number(i.price) || 0) * (Number(i.qty) || 0);
    }, 0);
  }
  function refreshHeaderCount() {
    var el = document.getElementById("header-cart-count");
    if (!el) return;
    var n = cartCount();
    if (n > 0) {
      el.textContent = String(n);
      el.hidden = false;
      el.removeAttribute("hidden");
      el.style.display = "";
    } else {
      el.textContent = "";
      el.hidden = true;
      el.setAttribute("hidden", "");
    }
  }

  function addItem(item) {
    var key = [item.slug || "", item.color || "", item.size || ""].join("|");
    var found = null;
    for (var i = 0; i < cart.length; i++) if (cart[i].key === key) found = cart[i];
    if (found) found.qty = (Number(found.qty) || 0) + (Number(item.qty) || 1);
    else
      cart.push({
        key: key,
        slug: item.slug || "",
        title: item.title || "Product",
        price: Number(item.price) || 0,
        oldPrice: Number(item.oldPrice) || 0,
        image: item.image || "",
        color: item.color || "",
        size: item.size || "",
        qty: Number(item.qty) || 1,
      });
    saveCart();
    refreshHeaderCount();
    renderCart();
    openCart();
  }

  /* ---------------- cart drawer ---------------- */
  var drawer = null;

  function buildDrawer() {
    if (document.getElementById("lf-cart")) return;
    var wrap = document.createElement("div");
    wrap.innerHTML =
      '<div class="lf-cart-overlay" id="lf-cart-overlay"></div>' +
      '<aside class="lf-cart" id="lf-cart" aria-hidden="true" aria-label="Shopping cart">' +
      '  <div class="lf-cart-head">' +
      '    <h2 class="lf-cart-title">Cart <span class="lf-cart-badge" id="lf-cart-badge">0</span></h2>' +
      '    <button class="lf-cart-close" id="lf-cart-close" type="button" aria-label="Close cart">' +
      '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="20" height="20"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>' +
      "    </button>" +
      "  </div>" +
      '  <div class="lf-cart-body" id="lf-cart-body"></div>' +
      '  <div class="lf-cart-footer" id="lf-cart-footer"></div>' +
      "</aside>";
    while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

    document.getElementById("lf-cart-close").addEventListener("click", closeCart);
    document.getElementById("lf-cart-overlay").addEventListener("click", closeCart);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeCart();
    });
  }

  var upsellCache = null;
  function upsellBlock() {
    return '<div class="lf-upsell" id="lf-upsell"></div>';
  }
  function hydrateUpsell() {
    var host = document.getElementById("lf-upsell");
    if (!host) return;
    if (upsellCache) return fillUpsell(host, upsellCache);
    fetch(BASE + "assets/products.json")
      .then(function (r) {
        return r.json();
      })
      .then(function (items) {
        upsellCache = items || [];
        fillUpsell(host, upsellCache);
      })
      .catch(function () {});
  }
  function fillUpsell(host, items) {
    var picks = items.filter(function (p) {
      return !cart.some(function (c) {
        return c.slug === p.slug;
      });
    }).slice(0, 2);
    if (!picks.length) return;
    host.innerHTML =
      '<p class="lf-upsell-title">You may also like</p>' +
      picks
        .map(function (p) {
          return (
            '<div class="lf-up-item">' +
            '<a href="' +
            BASE +
            "products/" +
            p.slug +
            '.html"><img src="' +
            BASE +
            p.image +
            '" alt="' +
            esc(p.title) +
            '" loading="lazy"></a>' +
            '<div class="lf-up-info"><a class="lf-up-name" href="' +
            BASE +
            "products/" +
            p.slug +
            '.html">' +
            esc(p.title) +
            '</a><span class="lf-up-price">' +
            money(p.price) +
            "</span></div>" +
            '<a class="lf-up-cta" href="' +
            BASE +
            "products/" +
            p.slug +
            '.html">Choose Variations</a>' +
            "</div>"
          );
        })
        .join("");
  }

  function freeShippingBlock(total) {
    var done = total >= FREE_SHIPPING;
    var pct = Math.max(0, Math.min(100, (total / FREE_SHIPPING) * 100));
    var msg = done
      ? "Congratulations! You've received free shipping! 🎉"
      : "You're only " + (FREE_SHIPPING - total).toFixed(2) + " EGP away from free shipping! 🚚";
    return (
      '<div class="lf-ship-card">' +
      '<div class="lf-ship-msg">' +
      msg +
      "</div>" +
      '<div class="lf-ship-track"><span style="width:' +
      pct.toFixed(1) +
      '%"></span></div>' +
      upsellBlock() +
      "</div>"
    );
  }

  function itemMarkup(item, index) {
    var link = BASE + "products/" + esc(item.slug) + ".html";
    var variants =
      (item.color ? '<p class="lf-ci-variant">Color: ' + esc(item.color) + "</p>" : "") +
      (item.size ? '<p class="lf-ci-variant">Size: ' + esc(item.size) + "</p>" : "");
    return (
      '<div class="lf-cart-item" data-index="' +
      index +
      '">' +
      '<a class="lf-ci-media" href="' +
      link +
      '"><img src="' +
      esc(item.image) +
      '" alt="' +
      esc(item.title) +
      '" loading="lazy"></a>' +
      '<div class="lf-ci-content">' +
      '<div class="lf-ci-top"><a class="lf-ci-name" href="' +
      link +
      '">' +
      esc(item.title) +
      "</a>" +
      '<span class="lf-ci-price">' +
      money(item.price) +
      "</span></div>" +
      variants +
      '<p class="lf-ci-total">Total ' +
      money(item.price * item.qty) +
      "</p>" +
      '<div class="lf-ci-actions">' +
      '<div class="lf-qty">' +
      '<button type="button" data-act="inc" aria-label="Increase quantity"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" width="14" height="14"><path d="M12 5v14M5 12h14"/></svg></button>' +
      '<span class="lf-qty-val">' +
      item.qty +
      "</span>" +
      '<button type="button" data-act="dec" aria-label="Decrease quantity"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" width="14" height="14"><path d="M5 12h14"/></svg></button>' +
      "</div>" +
      '<button type="button" class="lf-ci-remove" data-act="remove" aria-label="Remove item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="18" height="18"><path stroke-linecap="round" stroke-linejoin="round" d="M6 7h12M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7m-8 0 1 12h8l1-12"/></svg></button>' +
      "</div>" +
      "</div>" +
      "</div>"
    );
  }

  function renderCart() {
    buildDrawer();
    var badge = document.getElementById("lf-cart-badge");
    var body = document.getElementById("lf-cart-body");
    var footer = document.getElementById("lf-cart-footer");
    if (!body || !footer) return;
    var count = cartCount();
    if (badge) badge.textContent = String(count);

    if (!cart.length) {
      body.innerHTML =
        freeShippingBlock(0) +
        '<div class="lf-cart-empty">' +
        '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M12 20h40l-4 28a6 6 0 0 1-6 5H22a6 6 0 0 1-6-5L12 20Z" stroke="currentColor" stroke-width="1.2"/><path d="M24 20a8 8 0 0 1 16 0" stroke="currentColor" stroke-width="1.2"/></svg>' +
        "<h3>Empty Cart</h3>" +
        "<p>You have no items in your cart</p>" +
        '<a class="lf-empty-link" href="' +
        BASE +
        'collections/new-arrivals.html">Continue Shopping</a>' +
        "</div>";
      footer.innerHTML = "";
      footer.style.display = "none";
      hydrateUpsell();
      return;
    }

    footer.style.display = "";
    body.innerHTML =
      freeShippingBlock(cartTotal()) +
      '<div class="lf-cart-list">' +
      cart.map(itemMarkup).join("") +
      "</div>";

    var total = cartTotal();
    footer.innerHTML =
      '<div class="lf-cart-total"><span>Product Total</span><strong>' +
      money(total) +
      "</strong></div>" +
      '<p class="lf-cart-note">Shipping and discount calculated at checkout.</p>' +
      '<button type="button" class="lf-checkout" id="lf-checkout">Check Out</button>' +
      '<div class="lf-cart-continue">Or <button type="button" id="lf-continue">Continue Shopping ←</button></div>';

    body.querySelectorAll(".lf-cart-item").forEach(function (row) {
      var index = Number(row.getAttribute("data-index"));
      row.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-act]");
        if (!btn) return;
        var act = btn.getAttribute("data-act");
        var item = cart[index];
        if (!item) return;
        if (act === "inc") item.qty = (Number(item.qty) || 0) + 1;
        if (act === "dec") item.qty = Math.max(0, (Number(item.qty) || 0) - 1);
        if (act === "remove" || item.qty === 0) cart.splice(index, 1);
        saveCart();
        refreshHeaderCount();
        renderCart();
      });
    });

    var checkout = document.getElementById("lf-checkout");
    if (checkout)
      checkout.addEventListener("click", function () {
        toast("This is a demo store — checkout is disabled.");
      });
    var cont = document.getElementById("lf-continue");
    if (cont) cont.addEventListener("click", closeCart);
    hydrateUpsell();
  }

  function openCart() {
    buildDrawer();
    renderCart();
    var overlay = document.getElementById("lf-cart-overlay");
    var panel = document.getElementById("lf-cart");
    if (!overlay || !panel) return;
    overlay.classList.add("is-open");
    panel.classList.add("is-open");
    panel.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("lf-lock");
    var close = document.getElementById("lf-cart-close");
    if (close) setTimeout(function () { close.focus(); }, 50);
  }
  function closeCart() {
    var overlay = document.getElementById("lf-cart-overlay");
    var panel = document.getElementById("lf-cart");
    if (overlay) overlay.classList.remove("is-open");
    if (panel) {
      panel.classList.remove("is-open");
      panel.setAttribute("aria-hidden", "true");
    }
    document.documentElement.classList.remove("lf-lock");
  }

  document.addEventListener("cart-click", function () {
    openCart();
  });
  $$(".cart-btn").forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      openCart();
    });
  });

  /* ---------------- quick add on product cards ---------------- */
  document.addEventListener("quick-add", function (e) {
    var btn = e.target.closest(".ab-plist-add-btn, .ab-pgrid-add-btn");
    var card = e.target.closest(".ab-plist-card, .ab-pgrid-card");
    if (!btn || !card) return;
    e.preventDefault();
    var href = card.getAttribute("href") || "";
    var slug = href.split("/").pop().replace(".html", "").split("?")[0];
    var name = card.querySelector(".ab-plist-name, .ab-pgrid-name");
    var price = card.querySelector(".ab-plist-price, .ab-pgrid-price");
    var oldPrice = card.querySelector(".ab-price-old");
    var img = card.querySelector(".ab-plist-img-primary, .ab-pgrid-img-primary");
    addItem({
      slug: slug,
      title: name ? name.textContent.trim() : "Product",
      price: price ? priceOf(price.textContent) : 0,
      oldPrice: oldPrice ? priceOf(oldPrice.textContent) : 0,
      image: img ? assetPath(img.getAttribute("src")) : "",
      qty: 1,
    });
  });

  /* ---------------- product page ---------------- */
  function selectedVariation(prefix) {
    var headings = $$(".variation_name");
    for (var i = 0; i < headings.length; i++) {
      if (headings[i].textContent.trim().toLowerCase().indexOf(prefix.toLowerCase()) === 0) {
        var text = headings[i].textContent.trim();
        return text.split(":").slice(1).join(":").trim();
      }
    }
    return "";
  }

  function productQty() {
    var el = $(".quantity_btn_container p");
    return el ? Math.max(1, parseInt(el.textContent, 10) || 1) : 1;
  }
  function setProductQty(n) {
    n = Math.max(1, Math.min(99, n));
    var el = $(".quantity_btn_container p");
    if (el) el.textContent = String(n);
    var fixed = $(".ab-fixed-buy-qty-value");
    if (fixed) fixed.textContent = String(n);
    return n;
  }

  function productData() {
    var name = $(".ab-pd-name");
    var price = $(".ab-pd-price");
    var oldPrice = $(".ab-pd-price-old");
    var active = $(".ab-gallery-slide.ab-active img");
    var img = active || $(".ab-gallery-slide img");
    return {
      slug: document.body.getAttribute("data-product-slug") || "",
      title: name ? name.textContent.trim() : "Product",
      price: price ? priceOf(price.textContent) : 0,
      oldPrice: oldPrice ? priceOf(oldPrice.textContent) : 0,
      image: img ? assetPath(img.getAttribute("src")) : "",
      color: selectedVariation("Color"),
      size: selectedVariation("Size"),
      qty: productQty(),
    };
  }

  function addFromProductPage() {
    var data = productData();
    if (!data.price) {
      var fixedPrice = $(".ab-fixed-buy-price");
      if (fixedPrice) data.price = priceOf(fixedPrice.textContent);
    }
    var activeThumb = $(".ab-gallery-thumb.ab-active img");
    if (activeThumb && !data.image) data.image = assetPath(activeThumb.getAttribute("src"));
    addItem(data);
    var btn = $(".add_to_cart_btn");
    if (btn) {
      var old = btn.innerHTML;
      btn.innerHTML = "Added ✓";
      setTimeout(function () {
        btn.innerHTML = old;
      }, 1400);
    }
  }

  if (document.body.getAttribute("data-page") === "product") {
    // gallery navigation + lightbox (the live app handles these in React)
    (function initGallery() {
      var gallery = $(".ab-gallery");
      if (!gallery) return;
      var track = gallery.querySelector(".ab-gallery-track");
      var slides = $$(".ab-gallery-slide", gallery);
      var dots = $$(".ab-gallery-dot", gallery);
      var thumbs = $$(".ab-gallery-thumb", gallery);
      var counter = gallery.querySelector(".ab-dg-counter");
      if (!track || !slides.length) return;
      var index = 0;
      slides.forEach(function (s, i) {
        if (s.classList.contains("ab-active")) index = i;
      });
      function show(i) {
        index = (i + slides.length) % slides.length;
        slides.forEach(function (s, n) {
          s.classList.toggle("ab-active", n === index);
        });
        dots.forEach(function (d, n) {
          d.classList.toggle("ab-active", n === index);
        });
        thumbs.forEach(function (t, n) {
          t.classList.toggle("ab-active", n === index);
        });
        track.style.transform = "translateX(" + -index * 100 + "%)";
        track.style.transitionDuration = "350ms";
        if (counter) counter.textContent = index + 1 + " / " + slides.length;
        var slider = gallery.querySelector(".ab-gallery-slider");
        var active = slides[index].querySelector("img, video");
        if (slider && active && active.offsetHeight > 0) {
          slider.style.height = active.offsetHeight + "px";
          track.style.height = active.offsetHeight + "px";
        }
      }
      var prev = gallery.querySelector(".ab-dg-prev");
      var next = gallery.querySelector(".ab-dg-next");
      if (prev) prev.addEventListener("click", function (e) { e.stopPropagation(); show(index - 1); });
      if (next) next.addEventListener("click", function (e) { e.stopPropagation(); show(index + 1); });
      dots.forEach(function (d, i) {
        d.addEventListener("click", function (e) { e.stopPropagation(); show(i); });
      });
      thumbs.forEach(function (t, i) {
        t.addEventListener("click", function (e) { e.stopPropagation(); show(i); });
      });
      // basic swipe for touch devices
      var startX = null;
      track.addEventListener("touchstart", function (e) { startX = e.touches[0].clientX; }, { passive: true });
      track.addEventListener("touchend", function (e) {
        if (startX == null) return;
        var dx = e.changedTouches[0].clientX - startX;
        startX = null;
        if (Math.abs(dx) > 40) show(index + (dx < 0 ? 1 : -1));
      }, { passive: true });

      // lightbox
      var lb = null;
      function lbImage() {
        var img = slides[index].querySelector("img");
        return img ? img.getAttribute("src") : "";
      }
      function buildLb() {
        lb = document.createElement("div");
        lb.className = "lf-lightbox";
        lb.innerHTML =
          '<button type="button" class="lf-lb-close" aria-label="Close">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" width="28" height="28"><path stroke-linecap="round" d="M6 18 18 6M6 6l12 12"/></svg></button>' +
          '<button type="button" class="lf-lb-prev" aria-label="Previous"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" width="34" height="34"><path stroke-linecap="round" stroke-linejoin="round" d="M14 6l-6 6 6 6"/></svg></button>' +
          '<img class="lf-lb-img" alt="">' +
          '<button type="button" class="lf-lb-next" aria-label="Next"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" width="34" height="34"><path stroke-linecap="round" stroke-linejoin="round" d="M10 6l6 6-6 6"/></svg></button>' +
          '<div class="lf-lb-counter"></div>';
        document.body.appendChild(lb);
        lb.querySelector(".lf-lb-close").addEventListener("click", closeLb);
        lb.querySelector(".lf-lb-prev").addEventListener("click", function (e) { e.stopPropagation(); lbStep(-1); });
        lb.querySelector(".lf-lb-next").addEventListener("click", function (e) { e.stopPropagation(); lbStep(1); });
        lb.addEventListener("click", function (e) { if (e.target === lb) closeLb(); });
      }
      function openLb() {
        if (!lb) buildLb();
        lbUpdate();
        lb.classList.add("is-open");
        document.documentElement.classList.add("lf-lock");
      }
      function closeLb() {
        if (!lb) return;
        lb.classList.remove("is-open");
        document.documentElement.classList.remove("lf-lock");
      }
      function lbUpdate() {
        if (!lb) return;
        lb.querySelector(".lf-lb-img").src = lbImage();
        lb.querySelector(".lf-lb-counter").textContent = index + 1 + " / " + slides.length;
      }
      function lbStep(n) {
        show(index + n);
        lbUpdate();
      }
      $$(".ab-gallery-zoom, [data-gallery-open]").forEach(function (btn) {
        if (btn.classList.contains("ab-gallery-dot") || btn.classList.contains("ab-gallery-thumb")) return;
        btn.addEventListener("click", function (e) {
          e.preventDefault();
          openLb();
        });
      });
      document.addEventListener("keydown", function (e) {
        if (!lb || !lb.classList.contains("is-open")) return;
        if (e.key === "Escape") closeLb();
        if (e.key === "ArrowRight") lbStep(1);
        if (e.key === "ArrowLeft") lbStep(-1);
      });
    })();

    // variant selection
    $$(".button_variation").forEach(function (opt) {
      opt.addEventListener("click", function () {
        var group = opt.closest(".button_variations_container");
        if (!group) return;
        group.querySelectorAll(".button_variation").forEach(function (o) {
          o.classList.remove("button_variation_checked", "!bg-black", "!text-white", "border-black");
          o.classList.add("border-gray-200", "bg-white", "text-gray-900", "hover:bg-gray-50");
          o.setAttribute("aria-checked", "false");
        });
        opt.classList.add("button_variation_checked", "!bg-black", "!text-white", "border-black");
        opt.classList.remove("border-gray-200", "bg-white", "text-gray-900", "hover:bg-gray-50");
        opt.setAttribute("aria-checked", "true");
        var name = opt.closest("div.mt-4") && opt.closest("div.mt-4").querySelector(".variation_name");
        if (name) {
          var label = name.textContent.split(":")[0].trim();
          name.textContent = label + ": " + opt.textContent.trim();
        }
      });
    });

    // quantity +/- (first button is plus, last is minus)
    var qtyWrap = $(".quantity_btn_container");
    if (qtyWrap) {
      var qbtns = qtyWrap.querySelectorAll("button");
      if (qbtns.length >= 2) {
        qbtns[0].addEventListener("click", function () {
          setProductQty(productQty() + 1);
        });
        qbtns[qbtns.length - 1].addEventListener("click", function () {
          setProductQty(productQty() - 1);
        });
      }
    }

    document.addEventListener("increment-quantity", function () {
      setProductQty(productQty() + 1);
    });
    document.addEventListener("decrement-quantity", function () {
      setProductQty(productQty() - 1);
    });
    document.addEventListener("buy-now", function (e) {
      e.preventDefault();
      addFromProductPage();
    });

    var addBtn = $(".add_to_cart_btn");
    if (addBtn)
      addBtn.addEventListener("click", function (e) {
        e.preventDefault();
        addFromProductPage();
      });
    var buyBtn = $(".checkout_btn");
    if (buyBtn)
      buyBtn.addEventListener("click", function (e) {
        e.preventDefault();
        addFromProductPage();
      });

    // upsell carousel arrows
    $$(".p_details_container .min_value_swiper_button_prev, .p_details_container .min_value_swiper_button_next").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var carousel = btn.parentElement.querySelector(".min_value_carousel");
        if (!carousel) return;
        var track = carousel.querySelector(".swiper-wrapper");
        if (!track) return;
        var slide = track.querySelector(".swiper-slide");
        var step = slide ? slide.getBoundingClientRect().width : 335;
        var state = Number(carousel.getAttribute("data-lf-index") || "0");
        state += btn.classList.contains("min_value_swiper_button_next") ? 1 : -1;
        state = Math.max(0, Math.min(track.children.length - 1, state));
        carousel.setAttribute("data-lf-index", String(state));
        track.style.transform = "translate3d(" + -state * step + "px, 0, 0)";
        track.style.transitionDuration = "300ms";
      });
    });
  }

  /* ---------------- collection sorting ---------------- */
  var sortBtn = $('button[aria-haspopup="listbox"]');
  if (sortBtn && $(".ab-pgrid-wrap")) {
    sortBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var existing = $(".lf-sort-menu");
      if (existing) {
        existing.remove();
        return;
      }
      var menu = document.createElement("div");
      menu.className = "lf-sort-menu";
      menu.innerHTML =
        ["Highest Rate", "Lowest Price", "Highest Price", "Newest"]
          .map(function (x) {
            return '<button type="button" data-sort="' + x + '">' + x + "</button>";
          })
          .join("");
      sortBtn.parentElement.appendChild(menu);
      menu.addEventListener("click", function (ev) {
        var b = ev.target.closest("button[data-sort]");
        if (!b) return;
        var val = b.getAttribute("data-sort");
        var label = sortBtn.querySelector("span");
        if (label) label.textContent = val;
        sortCards(val);
        menu.remove();
      });
      setTimeout(function () {
        document.addEventListener("click", function close() {
          var m = $(".lf-sort-menu");
          if (m) m.remove();
          document.removeEventListener("click", close);
        });
      }, 0);
    });
  }

  function sortCards(mode) {
    var wrap = $(".ab-pgrid-wrap");
    if (!wrap) return;
    var cards = $$(".ab-pgrid-card", wrap);
    cards.forEach(function (c, i) {
      if (!c.hasAttribute("data-orig")) c.setAttribute("data-orig", String(i));
    });
    if (mode === "Newest") {
      cards.sort(function (a, b) {
        return Number(a.getAttribute("data-orig")) - Number(b.getAttribute("data-orig"));
      });
    } else if (mode === "Highest Rate") {
      cards.sort(function (a, b) {
        return Number(a.getAttribute("data-orig")) - Number(b.getAttribute("data-orig"));
      });
    } else {
      var dir = mode === "Lowest Price" ? 1 : -1;
      cards.sort(function (a, b) {
        var pa = priceOf((a.querySelector(".ab-pgrid-price") || a.querySelector(".ab-price-old") || {}).textContent);
        var pb = priceOf((b.querySelector(".ab-pgrid-price") || b.querySelector(".ab-price-old") || {}).textContent);
        return (pa - pb) * dir;
      });
    }
    var frag = document.createDocumentFragment();
    cards.forEach(function (c) {
      frag.appendChild(c);
    });
    wrap.appendChild(frag);
  }

  /* ---------------- search ---------------- */
  var searchInput = document.querySelector('input[data-search="input"]');
  if (searchInput) {
    var resultsHost = $("main .mt-6 > div");
    var catalog = null;
    var loading = false;

    function loadCatalog(cb) {
      if (catalog) return cb(catalog);
      if (loading) {
        setTimeout(function () {
          loadCatalog(cb);
        }, 120);
        return;
      }
      loading = true;
      fetch(BASE + "assets/products.json")
        .then(function (r) {
          return r.json();
        })
        .then(function (data) {
          catalog = data;
          loading = false;
          cb(data);
        })
        .catch(function () {
          loading = false;
          cb([]);
        });
    }

    function searchCard(p) {
      var href = BASE + "products/" + p.slug + ".html";
      var discount = p.oldPrice > p.price ? Math.round(((p.oldPrice - p.price) / p.oldPrice) * 100) : 0;
      return (
        '<a href="' +
        href +
        '" class="ab-pgrid-card ab-visible">' +
        '<div class="ab-pgrid-badge-stack">' +
        (discount ? '<span class="ab-pgrid-badge ab-sale-badge">-' + discount + "%</span>" : "") +
        "</div>" +
        '<div class="ab-pgrid-media">' +
        '<img class="ab-pgrid-img-primary" src="' +
        BASE +
        p.image +
        '" alt="' +
        esc(p.title) +
        '" loading="lazy">' +
        '<img class="ab-pgrid-img-hover" src="' +
        BASE +
        p.image +
        '" alt="' +
        esc(p.title) +
        '" loading="lazy">' +
        "</div>" +
        '<div class="ab-pgrid-info"><p class="ab-pgrid-name">' +
        esc(p.title) +
        "</p>" +
        '<div class="ab-pgrid-price-row">' +
        (p.oldPrice > p.price
          ? '<span class="ab-price-old">' + money(p.oldPrice).replace(" EGP", "") + ' <span class="ab-currency">EGP</span></span><span class="ab-pgrid-price ab-price-sale">' + money(p.price).replace(" EGP", "") + ' <span class="ab-currency">EGP</span></span>'
          : '<span class="ab-pgrid-price">' + money(p.price).replace(" EGP", "") + ' <span class="ab-currency">EGP</span></span>') +
        "</div></div></a>"
      );
    }

    function renderResults(q) {
      if (!resultsHost) return;
      q = q.trim().toLowerCase();
      if (!q) {
        resultsHost.innerHTML = "";
        return;
      }
      loadCatalog(function (items) {
        var found = items.filter(function (p) {
          return (
            p.title.toLowerCase().indexOf(q) !== -1 ||
            (p.description || "").toLowerCase().indexOf(q) !== -1 ||
            (p.colors || []).join(" ").toLowerCase().indexOf(q) !== -1
          );
        });
        if (!found.length) {
          resultsHost.innerHTML = '<p class="lf-no-results">No products found for “' + esc(q) + '”.</p>';
          return;
        }
        resultsHost.innerHTML =
          '<p class="lf-results-count">' +
          found.length +
          " result" +
          (found.length === 1 ? "" : "s") +
          "</p>" +
          '<section class="ab-pgrid lf-search-grid"><div class="ab-pgrid-wrap ab-pgrid-wrap--no-hero">' +
          found.map(searchCard).join("") +
          "</div></section>";
      });
    }

    var timer = null;
    searchInput.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        renderResults(searchInput.value);
      }, 180);
    });
    searchInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        renderResults(searchInput.value);
      }
    });
    var searchBtn = document.querySelector('[data-search="button"]');
    if (searchBtn)
      searchBtn.addEventListener("click", function () {
        renderResults(searchInput.value);
      });
  }

  /* ---------------- newsletter forms ---------------- */
  function toast(message) {
    var el = document.getElementById("lf-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "lf-toast";
      el.className = "lf-toast";
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("is-open");
    clearTimeout(el._t);
    el._t = setTimeout(function () {
      el.classList.remove("is-open");
    }, 3200);
  }
  window.lfToast = toast;

  document.addEventListener("footer-subscribe", function (e) {
    if (e.detail && e.detail.email) toast("Thank you for subscribing!");
  });
  $$(".newsletter-luxe__form, .ab-footer-subscribe-form").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var input = form.querySelector('input[type="email"]');
      if (input && input.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.value)) {
        toast("Please enter a valid email address.");
        input.focus();
        return;
      }
      if (input) input.value = "";
      toast("Thank you for subscribing!");
    });
  });

  /* ---------------- init ---------------- */
  function init() {
    // The live theme detects the home route from the URL. This clone is served
    // from /clones/luxury-fashion/, so force the home state on index.html.
    if (document.body.getAttribute("data-page") === "home") {
      var enforceHome = function () {
        document.body.classList.add("is-home");
        document.documentElement.classList.add("ab-route-home");
      };
      enforceHome();
      window.addEventListener("load", enforceHome);
      setTimeout(enforceHome, 300);
      setTimeout(enforceHome, 1500);
    }

    refreshHeaderCount();
    // keep the header badge consistent if another script rewrites it
    var badge = document.getElementById("header-cart-count");
    if (badge && window.MutationObserver) {
      var obs = new MutationObserver(function () {
        var n = cartCount();
        if (n > 0 && badge.textContent !== String(n)) {
          badge.textContent = String(n);
          badge.hidden = false;
          badge.removeAttribute("hidden");
        }
      });
      obs.observe(badge, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    }
    document.documentElement.classList.remove("lf-lock");
    document.documentElement.classList.remove("ab-nav-pending");

    // recalculate gallery height after fonts/images settle
    window.addEventListener("load", function () {
      setTimeout(function () {
        window.dispatchEvent(new Event("resize"));
      }, 60);
    });
    setTimeout(function () {
      window.dispatchEvent(new Event("resize"));
    }, 1200);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
