import React, { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useStorePage } from '../../hooks/useStorePage';
import { sanitizeStorefrontHtml } from '../utils/html';

type StorePageLandingSettings = {
  company?: { id?: string; name?: string };
  storefront?: {
    settings?: { storeName?: string };
    header?: { brandName?: string };
  };
};

type StorePageLandingProps = {
  settings?: StorePageLandingSettings | null;
  fallbackBrandName?: string;
  slugOverride?: string;
};

const WHATSAPP_HREF = 'https://wa.me/966561537992';
const PHONE_HREF = 'tel:+966561537992';

/**
 * Standalone merchant store page (`/sp/:slug`).
 * Renders the sanitized page HTML full-bleed, without the storefront chrome,
 * so paid-traffic landing pages are not wrapped in catalog navigation.
 */
const StorePageLanding: React.FC<StorePageLandingProps> = ({ settings, fallbackBrandName, slugOverride }) => {
  const location = useLocation();
  const slug = useMemo(() => {
    if (slugOverride && slugOverride.trim()) return slugOverride.trim();
    const raw = location.pathname.replace(/^\/sp\/?/, '').split('/')[0] || '';
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }, [location.pathname, slugOverride]);

  const companyId: string | undefined =
    settings?.company?.id ||
    (settings as { companyId?: string } | null | undefined)?.companyId;
  const { page, loading } = useStorePage(slug, companyId);

  const brandName =
    settings?.storefront?.settings?.storeName ||
    settings?.storefront?.header?.brandName ||
    settings?.company?.name ||
    fallbackBrandName ||
    '';

  useEffect(() => {
    if (!page) return;

    const head = document.head;
    const previousTitle = document.title;
    const created: HTMLElement[] = [];

    const setMeta = (key: string, content: string, attr: 'name' | 'property' = 'name') => {
      if (!content) return;
      let el = head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        head.appendChild(el);
        created.push(el);
      }
      el.setAttribute('content', content);
    };

    const title = page.metaTitle?.trim() || `${page.title}${brandName ? ` | ${brandName}` : ''}`;
    document.title = title;

    const description =
      page.metaDescription?.trim() ||
      page.content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155);

    const origin = window.location.origin;
    const canonicalUrl = `${origin}/sp/${encodeURIComponent(slug)}`;
    const imageMatch = page.content.match(/<img[^>]+src="([^"]+)"/i);
    const imageUrl = imageMatch ? imageMatch[1] : '';

    setMeta('description', description);
    setMeta('robots', 'index,follow');
    setMeta('og:type', 'website', 'property');
    setMeta('og:locale', 'ar_SA', 'property');
    setMeta('og:site_name', brandName, 'property');
    setMeta('og:title', title, 'property');
    setMeta('og:description', description, 'property');
    setMeta('og:url', canonicalUrl, 'property');
    if (imageUrl) setMeta('og:image', imageUrl, 'property');
    setMeta('twitter:card', imageUrl ? 'summary_large_image' : 'summary');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    if (imageUrl) setMeta('twitter:image', imageUrl);

    let canonicalEl = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      head.appendChild(canonicalEl);
      created.push(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalUrl);

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'HomeAndConstructionBusiness',
      name: brandName || 'المصرية',
      description,
      url: canonicalUrl,
      image: imageUrl || undefined,
      telephone: '+966561537992',
      areaServed: { '@type': 'City', name: 'الرياض' },
      address: { '@type': 'PostalAddress', addressLocality: 'الرياض', addressCountry: 'SA' },
      priceRange: 'SAR',
      openingHours: 'Sa-Th 08:00-21:00',
    };
    const schemaEl = document.createElement('script');
    schemaEl.type = 'application/ld+json';
    schemaEl.textContent = JSON.stringify(schema);
    head.appendChild(schemaEl);
    created.push(schemaEl);

    return () => {
      document.title = previousTitle;
      created.forEach((el) => el.parentNode?.removeChild(el));
    };
  }, [page, brandName, slug]);

  if (loading) {
    return (
      <div style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', background: '#F7F4EF' }}>
        <div className="sp-landing__spinner" aria-label="loading" />
        <style>{'.sp-landing__spinner{width:34px;height:34px;border:3px solid #E0D9CE;border-top-color:#A97B2F;border-radius:50%;animation:sp-spin .8s linear infinite}@keyframes sp-spin{to{transform:rotate(360deg)}}'}</style>
      </div>
    );
  }

  if (!page) {
    return (
      <div dir="rtl" style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', background: '#F7F4EF', fontFamily: 'system-ui,Tahoma,sans-serif' }}>
        <p style={{ color: '#5A5249' }}>الصفحة غير متاحة حاليًا.</p>
      </div>
    );
  }

  const safeHtml = sanitizeStorefrontHtml(page.content);

  return (
    <div className="sp-landing" dir="rtl">
      <style>{`
        .sp-landing{background:#F7F4EF;color:#14100D;min-height:100vh;font-family:"IBM Plex Sans Arabic",system-ui,-apple-system,Tahoma,sans-serif}
        .sp-landing *{box-sizing:border-box}
        .sp-landing img{max-width:100%}
        .sp-landing__bar{position:sticky;top:0;z-index:30;background:rgba(247,244,239,.94);backdrop-filter:blur(8px);border-bottom:1px solid rgba(20,16,13,.12)}
        .sp-landing__bar-in{max-width:1180px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px}
        .sp-landing__brand{font-size:17px;font-weight:700;text-decoration:none;color:#14100D;display:flex;align-items:baseline;gap:8px}
        .sp-landing__brand small{font-size:11px;font-weight:500;color:#6B6156}
        .sp-landing__actions{display:flex;gap:8px}
        .sp-landing__btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 16px;border-radius:4px;font-size:14px;font-weight:600;text-decoration:none}
        .sp-landing__btn--solid{background:#14100D;color:#fff}
        .sp-landing__btn--ghost{border:1px solid rgba(20,16,13,.2);color:#14100D}
        .sp-landing__mbar{display:none}
        @media (max-width:640px){
          .sp-landing__bar-in{padding:10px 14px}
          .sp-landing__btn--ghost{display:none}
          .sp-landing{padding-bottom:56px}
          .sp-landing__mbar{display:grid;grid-template-columns:1fr 1fr;position:fixed;inset-inline:0;bottom:0;z-index:60;background:#14100D}
          .sp-landing__mbar a{display:flex;align-items:center;justify-content:center;min-height:54px;font-weight:700;font-size:15px;text-decoration:none}
          .sp-landing__mbar a:first-child{background:#A97B2F;color:#14100D}
          .sp-landing__mbar a:last-child{color:#fff}
        }
      `}</style>

      <div className="sp-landing__bar">
        <div className="sp-landing__bar-in">
          <a className="sp-landing__brand" href="/">
            {brandName}
            <small>تكسيات وديكور — الرياض</small>
          </a>
          <div className="sp-landing__actions">
            <a className="sp-landing__btn sp-landing__btn--ghost" href={PHONE_HREF}>0561537992</a>
            <a className="sp-landing__btn sp-landing__btn--solid" href={WHATSAPP_HREF} target="_blank" rel="noopener">واتساب</a>
          </div>
        </div>
      </div>

      <main dangerouslySetInnerHTML={{ __html: safeHtml }} />

      <div className="sp-landing__mbar">
        <a href={WHATSAPP_HREF} target="_blank" rel="noopener">واتساب</a>
        <a href={PHONE_HREF}>اتصال</a>
      </div>
    </div>
  );
};

export default StorePageLanding;
