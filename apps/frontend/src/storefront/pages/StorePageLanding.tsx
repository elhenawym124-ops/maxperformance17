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
    const previousTitle = document.title;
    const previousDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescContent = previousDesc?.getAttribute('content') ?? null;

    document.title = page.metaTitle || page.title || previousTitle;

    if (page.metaDescription) {
      let descEl = previousDesc;
      if (!descEl) {
        descEl = document.createElement('meta');
        descEl.setAttribute('name', 'description');
        document.head.appendChild(descEl);
      }
      descEl.setAttribute('content', page.metaDescription);
    }

    return () => {
      document.title = previousTitle;
      if (previousDesc && previousDescContent !== null) {
        previousDesc.setAttribute('content', previousDescContent);
      }
    };
  }, [page]);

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
