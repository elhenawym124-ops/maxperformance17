// Extracts visible ad creative fields on Meta Ad Library or TikTok Creative Center,
// or rendered pricing text on Egyptian Geo-IP competitor websites.
(() => {
  function extractMetaAd() {
    const url = window.location.href;
    const host = window.location.hostname.toLowerCase();
    const isMeta = host.includes('facebook.com');
    const isTikTok = host.includes('tiktok.com');
    const isGoogleAds = host.includes('adstransparency.google.com');

    if (isMeta) {
      const firstImg = Array.from(document.querySelectorAll('img'))
        .find((img) => img.naturalWidth >= 200 && /scontent|fbcdn/i.test(img.src || ''));
      const firstVideo = document.querySelector('video');
      const landingLink = Array.from(document.querySelectorAll('a[href]'))
        .find((a) => /l\.facebook\.com\/l\.php|https?:\/\/(?!www\.facebook\.com)/i.test(a.href));
      const bodyText = (window.getSelection()?.toString() || '').trim();
      const idMatch = document.body.innerText.match(/(?:Library ID|معرّف المكتبة)[:\s]+(\d{6,})/i);
      const qParam = new URLSearchParams(window.location.search).get('q') || '';
      return {
        mode: 'swipe_ad',
        platform: 'facebook',
        competitorName: qParam || document.title.replace(/Meta Ad Library/i, '').trim(),
        adId: idMatch ? idMatch[1] : '',
        headline: bodyText.split('\n')[0]?.slice(0, 140) || '',
        copy: bodyText.slice(0, 1500),
        creativeUrl: firstImg ? firstImg.src : '',
        videoUrl: firstVideo ? (firstVideo.src || firstVideo.currentSrc || '') : '',
        destinationUrl: landingLink ? landingLink.href : url,
        snapshotUrl: url,
      };
    }

    if (isTikTok) {
      const firstImg = Array.from(document.querySelectorAll('img')).find((img) => img.naturalWidth >= 180);
      const firstVideo = document.querySelector('video');
      const sel = (window.getSelection()?.toString() || '').trim();
      const params = new URLSearchParams(window.location.search);
      const advName = params.get('adv_name') || params.get('keyword') || '';
      const idMatch = url.match(/(?:ad_id=|detail\/|id=)(\d{6,})/i);
      return {
        mode: 'swipe_ad',
        platform: 'tiktok',
        competitorName: advName || document.title.slice(0, 80),
        adId: idMatch ? idMatch[1] : '',
        headline: sel.split('\n')[0]?.slice(0, 140) || document.title.slice(0, 140),
        copy: sel.slice(0, 1500),
        creativeUrl: firstImg ? firstImg.src : '',
        videoUrl: firstVideo ? (firstVideo.src || firstVideo.currentSrc || '') : '',
        destinationUrl: url,
        snapshotUrl: url,
      };
    }

    if (isGoogleAds) {
      const firstImg = Array.from(document.querySelectorAll('img')).find((img) => img.naturalWidth >= 140);
      const sel = (window.getSelection()?.toString() || '').trim();
      const params = new URLSearchParams(window.location.search);
      const qName = params.get('domain') || params.get('text') || '';
      const creativeMatch = url.match(/\/creative\/([A-Za-z0-9_-]{6,})/i);
      return {
        mode: 'swipe_ad',
        platform: 'google',
        competitorName: qName || document.title.replace(/Google Ads Transparency Center/i, '').trim().slice(0, 80),
        adId: creativeMatch ? creativeMatch[1] : '',
        headline: sel.split('\n')[0]?.slice(0, 140) || qName || document.title.slice(0, 140),
        copy: sel.slice(0, 1500),
        creativeUrl: firstImg ? firstImg.src : '',
        videoUrl: '',
        destinationUrl: url,
        snapshotUrl: url,
      };
    }

    return {
      mode: 'page_capture',
      url,
      title: document.title || '',
      text: (document.body?.innerText || '').slice(0, 15000),
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'MAXP_EXTRACT_CURRENT') {
      sendResponse(extractMetaAd());
    }
  });
})();
