// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  isSafeDeveloperHrefOrSrc,
  sanitizeDeveloperBlockHtml,
} from '../developerHtmlSanitizer';

describe('developerHtmlSanitizer (Fail-Closed)', () => {
  it('strips scripts, iframes, forms, svg, inline styles, and event handlers', () => {
    const dirty = `
      <div class="card" style="position:fixed;inset:0" onclick="alert(1)">
        <h2>عرض خاص</h2>
        <script>alert('xss')</script>
        <iframe src="https://evil.example/phish"></iframe>
        <form action="https://evil.example"><input name="cc" /></form>
        <img src="javascript:alert(1)" onerror="alert(2)" />
        <a href="https://trusted.example/offer" target="_blank">تسوق</a>
      </div>
    `;
    const clean = sanitizeDeveloperBlockHtml(dirty);
    expect(clean).toContain('عرض خاص');
    expect(clean).toContain('href="https://trusted.example/offer"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('<form');
    expect(clean).not.toContain('<input');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('style=');
  });

  it('rejects unsafe href/src schemes', () => {
    expect(isSafeDeveloperHrefOrSrc('/uploads/a.webp')).toBe(true);
    expect(isSafeDeveloperHrefOrSrc('https://maxp.online/shop')).toBe(true);
    expect(isSafeDeveloperHrefOrSrc('javascript:alert(1)')).toBe(false);
    expect(isSafeDeveloperHrefOrSrc('data:text/html,<script>1</script>')).toBe(false);
    expect(isSafeDeveloperHrefOrSrc('/uploads/../secret')).toBe(false);
  });
});
