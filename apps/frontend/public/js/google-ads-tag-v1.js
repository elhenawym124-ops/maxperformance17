/**
 * Google Ads conversion tag for paid landing pages.
 *
 * Loaded from index.html as an external file (the strict CSP on the public
 * site only allows 'self' + googletagmanager.com scripts, so no inline copy).
 *
 * Only hosts listed in HOSTS get a tag + conversion events. Everything else
 * exits immediately, so the shared MaxP bundle stays untouched for other
 * tenants.
 */
(function () {
  if (window.__maxpAdsTag) return;
  window.__maxpAdsTag = true;

  var AW_ID = 'AW-18613809975';

  var HOSTS = {
    // المصرية — تكسيات أبواب المصاعد (الرياض)
    'almsrya.maxp.online': {
      whatsapp: AW_ID + '/2ujmCNPrnagdELfm4KtF',
      call: AW_ID + '/G4iqCNK_oagdELfm4KtF',
    },
  };

  var config = HOSTS[window.location.hostname];
  if (!config) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = window.gtag || gtag;

  var script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(AW_ID);
  document.head.appendChild(script);

  gtag('js', new Date());
  gtag('config', AW_ID);

  function track(label) {
    try {
      gtag('event', 'conversion', { send_to: label });
    } catch (e) {
      /* never break a link tap because of analytics */
    }
  }

  document.addEventListener(
    'click',
    function (event) {
      var node = event.target;
      var link = node && node.closest ? node.closest('a[href]') : null;
      if (!link) return;

      var href = link.getAttribute('href') || '';
      if (/^(https?:)?\/\/(wa\.me|api\.whatsapp\.com)\//i.test(href) || /^whatsapp:/i.test(href)) {
        track(config.whatsapp);
      } else if (/^tel:/i.test(href)) {
        track(config.call);
      }
    },
    true
  );
})();
