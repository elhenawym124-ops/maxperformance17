import React, { useCallback } from 'react';
import ZidElegantShadow from './ZidElegantShadow';
import headerHtml from './zidElegantHeader.html?raw';
import zidMeta from './zidElegantMeta.json';

type ZidElegantHeaderProps = {
  search?: { setIsOpen: (open: boolean) => void };
};

const ZidElegantHeader: React.FC<ZidElegantHeaderProps> = ({ search }) => {
  const handleReady = useCallback((root: ShadowRoot, host: HTMLElement) => {
    const header = root.querySelector('header');
    if (header) {
      const clone = header.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      clone.querySelectorAll('[data-nav-row]').forEach((el) => el.remove());
      clone.querySelectorAll('[data-nav-panel]').forEach((el) => el.remove());
      const fixed = document.createElement('div');
      fixed.className = 'zid-stuck-header';
      fixed.appendChild(clone);
      root.appendChild(fixed);
    }

    const onScroll = () => {
      host.classList.toggle('is-stuck', window.scrollY > 80);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    root.querySelectorAll('[data-nav-trigger]').forEach((trigger) => {
      const button = trigger as HTMLButtonElement;
      const panelId = button.getAttribute('aria-controls');
      const panel = panelId ? root.getElementById(panelId) : null;
      if (!panel) return;
      const setOpen = (open: boolean) => {
        panel.hidden = !open;
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
        button.closest('.nav-item')?.setAttribute('data-open', open ? 'true' : 'false');
      };
      button.addEventListener('click', (event) => {
        event.preventDefault();
        setOpen(panel.hidden);
      });
      const item = button.closest('.nav-item');
      item?.addEventListener('mouseenter', () => setOpen(true));
      item?.addEventListener('mouseleave', () => setOpen(false));
    });

    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <ZidElegantShadow
      html={headerHtml}
      hostClassName="zid-elegant-header zid-header-host"
      bodyAttrs={zidMeta.bodyAttrs}
      onSearchOpen={() => search?.setIsOpen(true)}
      onReady={handleReady}
    />
  );
};

export default ZidElegantHeader;
