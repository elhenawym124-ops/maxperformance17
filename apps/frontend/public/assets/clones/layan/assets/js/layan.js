/*
 * Layan UI behaviour (theme-wide). Zid cart / wishlist logic stays in main.js.
 *   [data-open="drawer-id"]  opens a .drawer (uses layout.jinja showOverlay/hideOverlay)
 *   [data-close]             closes the open drawer
 *   [data-tabs] [data-tab] [data-panel]   tab groups (aria-selected)
 *   .acc [data-acc]          accordions
 *   [data-rail="id"]         product/card rails (slick) with #id-prev / #id-next buttons
 *   .layan-nav               header gets .scrolled after 10px
 */
(function () {
  var rtl = document.documentElement.dir === 'rtl';
  var openDrawer = null;
  var lastFocus = null;

  function closeDrawer() {
    if (!openDrawer) return;
    openDrawer.classList.remove('active');
    openDrawer.setAttribute('aria-hidden', 'true');
    openDrawer = null;
    if (window.hideOverlay) window.hideOverlay();
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function showDrawer(id, opener) {
    var el = document.getElementById(id);
    if (!el) return;
    if (openDrawer && openDrawer !== el) closeDrawer();
    lastFocus = opener || document.activeElement;
    el.classList.add('active');
    el.setAttribute('aria-hidden', 'false');
    openDrawer = el;
    if (window.showOverlay) window.showOverlay(closeDrawer, 200);
    document.body.style.overflow = 'hidden';
    var focusable = el.querySelector('[data-autofocus]') || el.querySelector('button, a, input');
    if (focusable) setTimeout(function () { focusable.focus(); }, 60);
    el.dispatchEvent(new CustomEvent('drawer:open'));
  }

  window.layanDrawer = { open: showDrawer, close: closeDrawer };
  // Misk names, kept for anything that still calls them
  window.openCart = function () { showDrawer('cart-sidebar'); };
  window.closeCart = closeDrawer;

  document.addEventListener('click', function (e) {
    var o = e.target.closest('[data-open]');
    if (o) { e.preventDefault(); showDrawer(o.getAttribute('data-open'), o); return; }
    if (e.target.closest('[data-close]')) { closeDrawer(); }

    var tab = e.target.closest('[data-tab]');
    if (tab) {
      var g = tab.closest('[data-tabs]');
      if (g) {
        g.querySelectorAll('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', x === tab ? 'true' : 'false'); });
        g.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== tab.getAttribute('data-tab'); });
        if (window.jQuery) jQuery(g).find('.slick-initialized').slick('setPosition');
      }
    }

    var acc = e.target.closest('[data-acc]');
    if (acc) {
      var box = acc.closest('.acc');
      if (box) { box.classList.toggle('open'); acc.setAttribute('aria-expanded', box.classList.contains('open') ? 'true' : 'false'); }
    }
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

  // Tab keyboard support (arrow keys move between tabs)
  document.addEventListener('keydown', function (e) {
    var tab = e.target.closest && e.target.closest('[data-tab]');
    if (!tab || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    var tabs = Array.prototype.slice.call(tab.closest('[data-tabs]').querySelectorAll('[data-tab]'));
    var i = tabs.indexOf(tab);
    var step = (e.key === 'ArrowLeft') === rtl ? 1 : -1;
    var next = tabs[(i + step + tabs.length) % tabs.length];
    next.focus(); next.click();
  });

  // Header state: .scrolled after 10px; .compact (smart header) by position only — on past 160px, off again above
  // 60px (hysteresis, no scroll-direction flips: those made the menu row open/close with every small scroll-up).
  // Only touches the DOM when a state flips (the editor may re-render the header, so no cached nodes).
  var navScrolled = null, navCompact = null, navQueued = false;
  function onScroll() {
    navQueued = false;
    var y = window.scrollY;
    var on = y > 10;
    var compact = navCompact ? y > 60 : y > 160;
    if (on !== navScrolled) {
      navScrolled = on;
      document.querySelectorAll('.layan-nav').forEach(function (n) { n.classList.toggle('scrolled', on); });
    }
    if (compact !== navCompact) {
      navCompact = compact;
      document.querySelectorAll('.layan-nav.nav-smart').forEach(function (n) { n.classList.toggle('compact', !!compact); });
      setNavH();  // the header's height after this change — set once, things below transition with it
      if (!compact && window.layanFitNav) requestAnimationFrame(window.layanFitNav);  // menu row back: re-check what fits
    }
    stuckCheck(y);
  }
  window.addEventListener('scroll', function () { if (!navQueued) { navQueued = true; requestAnimationFrame(onScroll); } }, { passive: true });

  // --nav-h: the sticky header's height in its current state (0 when it isn't sticky), for things that stick below it
  // (product-list toolbar, filters). Written only when the state changes, never per frame — the header's height is
  // animated, and chasing it every frame (ResizeObserver) restyled the whole page each frame, which was the lag.
  // Target height = main row + menu row, from the sizes set in main-header.jinja (h-16 lg:h-20) and theme.css
  // (.nav-smart.compact: 3.5rem / lg 3.75rem; the folded menu row keeps its 1px top border).
  var navHpx = 0;
  function setNavH() {
    var n = document.querySelector('.layan-nav');
    if (!n || getComputedStyle(n).position !== 'sticky') { navHpx = 0; }
    else {
      var lg = window.matchMedia('(min-width: 1024px)').matches;
      var compact = n.classList.contains('compact');
      var row = n.querySelector('.nav-row');
      var rowOn = row && getComputedStyle(row).display !== 'none';
      var main = compact ? (lg ? 60 : 56) : (lg ? 80 : 64);
      navHpx = main + (rowOn ? (compact ? 1 : (row.firstElementChild ? row.firstElementChild.offsetHeight : 48) + 1) : 0);  // inner bar only — scrollHeight would count the dropdown panels
    }
    document.documentElement.style.setProperty('--nav-h', navHpx + 'px');
  }
  // .is-stuck on the product-list toolbar while it's pinned (one rect read per scroll frame, no computed-style reads)
  var stuckBar;
  function stuckCheck(y) {
    stuckBar = stuckBar && stuckBar.isConnected ? stuckBar : document.querySelector('.plp-sticky');
    if (!stuckBar) return;
    var stuck = y > 0 && stuckBar.getBoundingClientRect().top <= navHpx + 1;
    if (stuck !== stuckBar.classList.contains('is-stuck')) stuckBar.classList.toggle('is-stuck', stuck);
  }
  var navResizeT;
  window.addEventListener('resize', function () { clearTimeout(navResizeT); navResizeT = setTimeout(setNavH, 150); });
  document.addEventListener('DOMContentLoaded', function () { navScrolled = null; navCompact = null; setNavH(); onScroll(); });

  // Toast (used when the Zid toaster is not available)
  window.layanToast = function (msg) {
    var t = document.getElementById('layan-toast');
    if (!t) return;
    t.querySelector('[data-toast-text]').textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('show'); }, 2400);
  };

  // Header menu: move the links that don't fit into "More" (last ones first), so the menu never overlaps the logo.
  function fitNav(nav) {
    var menu = nav.querySelector('[data-nav-menu]'), more = nav.querySelector('[data-nav-more]');
    if (!menu || !more) return;
    var items = [].slice.call(menu.children);
    var extra = more.querySelectorAll('[data-nav-i]');
    items.forEach(function (li) { li.hidden = false; });
    [].forEach.call(extra, function (li) { li.hidden = true; });
    more.classList.remove('is-on', 'open');
    if (!nav.offsetParent || menu.scrollWidth <= menu.clientWidth + 1) return;
    more.classList.add('is-on');
    for (var i = items.length - 1; i >= 0 && menu.scrollWidth > menu.clientWidth + 1; i--) {
      items[i].hidden = true;
      var twin = more.querySelector('[data-nav-i="' + items[i].getAttribute('data-nav-i') + '"]');
      if (twin) twin.hidden = false;
    }
  }
  function fitAllNavs() { [].forEach.call(document.querySelectorAll('[data-nav]'), fitNav); }
  var fitRaf;
  window.addEventListener('resize', function () { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitAllNavs); });
  document.addEventListener('DOMContentLoaded', fitAllNavs);
  window.addEventListener('load', fitAllNavs);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAllNavs);
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-nav-more] > button');
    [].forEach.call(document.querySelectorAll('[data-nav-more].open'), function (m) { if (!btn || m !== btn.parentNode) { m.classList.remove('open'); m.querySelector('button').setAttribute('aria-expanded', 'false'); } });
    if (btn) { var open = btn.parentNode.classList.toggle('open'); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
  });
  window.layanFitNav = fitAllNavs;

  // Compact dropdowns open under their menu item; nudge one back inside the viewport when the item sits near an edge
  // (uses `translate`, the open/close animation owns `transform`).
  function keepInView(e) {
    var li = e.target.closest && e.target.closest('.nav-dd-compact');
    if (!li) return;
    var panel = li.querySelector('.nav-dropdown-menu');
    if (!panel) return;
    panel.style.translate = '';
    var r = panel.getBoundingClientRect(), pad = 16, dx = 0;
    if (r.left < pad) dx = pad - r.left;
    else if (r.right > window.innerWidth - pad) dx = window.innerWidth - pad - r.right;
    if (dx) panel.style.translate = Math.round(dx) + 'px 0';
  }
  document.addEventListener('mouseover', keepInView);
  document.addEventListener('focusin', keepInView);

  // Rails. Arrows are driven here, not by slick: tabbed sections (latest-products) have several rails sharing one
  // prev/next pair ([data-rail-nav]), and slick would bind every rail to it — a click moved the hidden rails too and the
  // last (hidden, 0-width) rail decided the disabled state. Only the visible rail of a nav group moves / sets the state.
  var railGroups = {};
  function visibleRail(navId) {
    var list = railGroups[navId] || [];
    for (var i = 0; i < list.length; i++) if (list[i].is(':visible') && list[i].hasClass('slick-initialized')) return list[i];
    return null;
  }
  function updateNav(navId) {
    var $r = visibleRail(navId);
    if (!$r) return;
    var s = $r.slick('getSlick'), show = s.options.slidesToShow;
    var $prev = jQuery(document.getElementById(navId + '-prev')), $next = jQuery(document.getElementById(navId + '-next'));
    var atStart = s.currentSlide <= 0, atEnd = s.currentSlide >= s.slideCount - show;
    $prev.toggleClass('slick-disabled', atStart).attr('aria-disabled', atStart ? 'true' : 'false');
    $next.toggleClass('slick-disabled', atEnd).attr('aria-disabled', atEnd ? 'true' : 'false');
    $prev.add($next).closest('[data-rail-nav]').toggleClass('invisible', s.slideCount <= show);
  }
  function bindNav(navId) {
    [['-prev', 'slickPrev'], ['-next', 'slickNext']].forEach(function (d) {
      var btn = document.getElementById(navId + d[0]);
      if (!btn || btn._layanNav) return;
      btn._layanNav = true;
      btn.classList.add('slick-arrow');
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var $r = visibleRail(navId);
        if ($r && !btn.classList.contains('slick-disabled')) $r.slick(d[1]);
      });
    });
  }
  function initRails(root) {
    if (!window.jQuery || !jQuery.fn.slick) return;
    var phone = nativeMq && nativeMq.matches;
    jQuery(root || document).find('[data-rail]').not('.slick-initialized').each(function () {
      var $r = jQuery(this);
      if (phone && this.hasAttribute('data-rail-native-mobile')) return; // native scroll on phones (theme.css)
      var id = $r.data('rail');
      var compact = $r.data('railSize') === 'compact';
      var desktop = parseFloat($r.data('railDesktop')) || (compact ? 3.2 : 4.3);
      var mobile = parseFloat($r.data('railMobile')) || 1.7;
      var tablet = parseFloat($r.data('railTablet'));
      var autoplay = String($r.data('railAutoplay')) === 'true';
      var navId = $r.data('railNav') || id;
      var group = railGroups[navId] = railGroups[navId] || [];
      if (!group.some(function (x) { return x[0] === $r[0]; })) group.push($r);
      bindNav(navId);
      $r.off('.layanRail').on('init.layanRail reInit.layanRail setPosition.layanRail afterChange.layanRail breakpoint.layanRail', function () {
        if ($r.is(':visible')) setTimeout(function () { updateNav(navId); }, 0);
      });
      $r.slick({
        rtl: rtl, slidesToShow: desktop, slidesToScroll: 2, infinite: false, arrows: false,
        autoplay: autoplay, autoplaySpeed: parseInt($r.data('railSpeed'), 10) || 4000,
        responsive: [
          { breakpoint: 1280, settings: { slidesToShow: compact ? 2.6 : Math.min(desktop, 3.3) } },
          { breakpoint: 1024, settings: { slidesToShow: tablet || Math.min(desktop, 2.4) } },
          { breakpoint: 640, settings: { slidesToShow: mobile, slidesToScroll: 1 } }
        ]
      });
    });
  }
  // [data-rail-native-mobile] rails: slick under 640px is a swipe-then-snap; there they stay a native scroller instead.
  // Crossing 640px (rotation, resize) starts or removes slick on those rails.
  var nativeMq = window.matchMedia ? window.matchMedia('(max-width: 639px)') : null;
  function onNativeMq() {
    if (!nativeMq.matches) { initRails(); return; }
    if (!window.jQuery || !jQuery.fn.slick) return;
    jQuery('[data-rail-native-mobile].slick-initialized').each(function () { jQuery(this).slick('unslick'); });
  }
  if (nativeMq) {
    if (nativeMq.addEventListener) nativeMq.addEventListener('change', onNativeMq);
    else if (nativeMq.addListener) nativeMq.addListener(onNativeMq);
  }
  window.layanInitRails = initRails;
  document.addEventListener('DOMContentLoaded', function () { initRails(); });
})();
