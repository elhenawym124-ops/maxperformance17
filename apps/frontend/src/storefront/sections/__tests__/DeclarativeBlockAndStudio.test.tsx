// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import DeclarativeBlockSection from '../DeclarativeBlockSection';
import { StudioManifestFieldsRenderer } from '../../studio/inspector/StudioManifestFieldsRenderer';
import { StudioSectionCatalogModal } from '../../studio/StudioSectionCatalogModal';

let mockActivePageKey = 'home';
const mockTheme: any = {
  id: 'custom-qa-theme',
  name: 'Custom QA Theme',
  direction: 'rtl',
  tokens: {},
  pages: {},
  customBlocks: [
    {
      id: 'promo-spotlight',
      label: 'بانر ترويجي مخصص',
      category: 'promotions',
      allowedPages: ['home', 'shop'],
      fields: [
        { key: 'title', label: 'عنوان العرض', type: 'text', placeholder: 'خصم 20%' },
        { key: 'ctaLink', label: 'رابط الزر', type: 'url', placeholder: '/shop' },
      ],
      template:
        '<div class="promo-box"><h3>{{settings.title}}</h3><a href="{{settings.ctaLink}}">اكتشف الآن</a></div>',
      css: '[data-custom-block="custom-qa-theme:promo-spotlight"] .promo-box { padding: 16px; }',
    },
  ],
};

vi.mock('../../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: mockTheme,
    activePageKey: mockActivePageKey,
  }),
}));

describe('DeclarativeBlockSection & Dynamic Studio Schema', () => {
  afterEach(() => {
    cleanup();
    mockActivePageKey = 'home';
  });

  it('renders sanitized HTML with escaped settings and scoped CSS on allowed pages', () => {
    render(
      <DeclarativeBlockSection
        section={{ type: 'declarative-block', variant: 'promo-spotlight' }}
        settings={{
          title: '<img src=x onerror=alert(1)>عرض الشتاء',
          ctaLink: 'javascript:alert(1)',
        }}
      />,
    );

    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.textContent).toContain('عرض الشتاء');
    expect(document.querySelector('img')).toBeNull();
    const link = screen.getByText('اكتشف الآن');
    expect(link).not.toHaveAttribute('href');
    expect(document.getElementById('maxp-custom-block-css-promo-spotlight')).not.toBeNull();
  });

  it('blocks declarative-block rendering and CSS injection on checkout page', () => {
    mockActivePageKey = 'checkout';
    const { container } = render(
      <DeclarativeBlockSection
        section={{ type: 'declarative-block', variant: 'promo-spotlight' }}
        settings={{ title: 'عرض', ctaLink: '/shop' }}
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(document.getElementById('maxp-custom-block-css-promo-spotlight')).toBeNull();
  });

  it('surfaces customBlocks dynamically inside Studio catalog and inspector fields', () => {
    render(
      <StudioManifestFieldsRenderer
        sectionType="declarative-block"
        settings={{ blockId: 'promo-spotlight', title: 'عرض' }}
        onUpdateField={vi.fn()}
      />,
    );
    expect(screen.getByText('عنوان العرض')).toBeInTheDocument();
    expect(screen.getByText('رابط الزر')).toBeInTheDocument();

    render(
      <StudioSectionCatalogModal
        isOpen={true}
        onClose={vi.fn()}
        onAddSection={vi.fn()}
      />,
    );
    expect(screen.getByText('بانر ترويجي مخصص')).toBeInTheDocument();
  });
});
