const fs = require('fs');
const os = require('os');
const path = require('path');
const { saveMegaProofImages, mergeProofImages, sniffImageType } = require('../../services/mega/megaProofImages');

// 1x1 transparent PNG
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('megaProofImages', () => {
  let baseDir;
  beforeEach(() => {
    baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mega-proof-'));
  });
  afterEach(() => {
    fs.rmSync(baseDir, { recursive: true, force: true });
  });

  test('keeps real images only, typed from their bytes', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const saved = await saveMegaProofImages({
      companyId: 'comp-1',
      trackingNumber: 'WY1',
      statusId: '5',
      images: [PNG_BASE64, `data:image/png;base64,${PNG_BASE64}`, html, 'not-base64!!', 42],
      baseDir,
    });

    // Same bytes twice → one file name (content hash), so retries do not duplicate.
    expect(new Set(saved.map((s) => s.url)).size).toBe(1);
    expect(saved[0]).toMatchObject({ statusId: '5' });
    expect(saved[0].url).toMatch(/^\/uploads\/shipping-proof\/comp-1\/WY1-[a-f0-9]{20}\.png$/);
    const files = fs.readdirSync(path.join(baseDir, 'comp-1'));
    expect(files).toHaveLength(1);
    expect(sniffImageType(Buffer.from('<svg/>'))).toBeNull();
  });

  test('never escapes the tenant folder through crafted ids', async () => {
    const saved = await saveMegaProofImages({
      companyId: '../../etc',
      trackingNumber: '../x',
      images: [PNG_BASE64],
      baseDir,
    });
    expect(saved[0].url.startsWith('/uploads/shipping-proof/etc/x-')).toBe(true);
    expect(fs.existsSync(path.join(baseDir, 'etc'))).toBe(true);
  });

  test('mergeProofImages de-duplicates by url and keeps the newest 12', () => {
    const old = Array.from({ length: 12 }, (_, i) => ({ url: `/u/${i}.png` }));
    const merged = mergeProofImages(old, [{ url: '/u/3.png' }, { url: '/u/new.png' }]);
    expect(merged).toHaveLength(12);
    expect(merged[merged.length - 1].url).toBe('/u/new.png');
    expect(merged.filter((m) => m.url === '/u/3.png')).toHaveLength(1);
  });
});
