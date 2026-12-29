// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import ProductDescription, {
  formatPlainOrMarkdownDescription,
} from '../sections/product-info/components/ProductDescription';

describe('ProductDescription markdown & plain-text formatting', () => {
  it('converts Markdown headings, bullet lists, and paragraphs into structured HTML', () => {
    const raw = [
      'بوت شتوي 2×1 — بوت قصير + رقبة قابلة للتركيب.',
      '',
      '### المميزات',
      '- الرقبة تنفك وتتركب بسهولة',
      '- خامة جلد ناعمة ومبطنة',
    ].join('\n');

    const { container } = render(<ProductDescription safeDescription={raw} />);

    expect(container.querySelector('h3')?.textContent).toBe('المميزات');
    const items = Array.from(container.querySelectorAll('ul li')).map((el) => el.textContent);
    expect(items).toEqual(['الرقبة تنفك وتتركب بسهولة', 'خامة جلد ناعمة ومبطنة']);
    expect(container.querySelector('p')?.textContent).toContain('بوت شتوي 2×1');
  });

  it('escapes raw script tags in plain text and preserves existing HTML descriptions', () => {
    const plainWithScript = '### وصف\n- <script>alert(1)</script>آمن';
    const formatted = formatPlainOrMarkdownDescription(plainWithScript);
    expect(formatted).not.toContain('<script>');
    expect(formatted).toContain('<h3>وصف</h3>');

    const htmlInput = '<p><strong>منتج</strong> فاخر</p>';
    expect(formatPlainOrMarkdownDescription(htmlInput)).toBe(htmlInput);
  });
});
