jest.mock('../utils/safeOutboundUrl', () => ({
  assertSafeOutboundUrl: jest.fn(async (url) => new URL(url)),
}));

const sharp = require('sharp');
const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');
const { inspectImages } = require('../services/marketplaceListingImages');

const originalFetch = global.fetch;

function hex(color) {
  const clean = String(color).replace('#', '');
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

async function makeImage({
  width = 1200, height = 1200, background = '#ffffff', boxColor = '#3366cc', boxRatio = 0.5, format = 'jpeg',
} = {}) {
  const channels = 3;
  const raw = Buffer.alloc(width * height * channels);
  const bg = hex(background);
  const fg = hex(boxColor);
  const boxW = Math.max(1, Math.floor(width * boxRatio));
  const boxH = Math.max(1, Math.floor(height * boxRatio));
  const x0 = Math.floor((width - boxW) / 2);
  const y0 = Math.floor((height - boxH) / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * channels;
      const inside = x >= x0 && x < x0 + boxW && y >= y0 && y < y0 + boxH;
      const color = inside ? fg : bg;
      raw[i] = color[0];
      raw[i + 1] = color[1];
      raw[i + 2] = color[2];
    }
  }
  const img = sharp(raw, { raw: { width, height, channels } });
  if (format === 'png') return img.png().toBuffer();
  if (format === 'webp') return img.webp().toBuffer();
  return img.jpeg({ quality: 100 }).toBuffer();
}

function makeResponse(buffer, { status = 200, contentType = 'image/jpeg', location = null } = {}) {
  const headers = new Map();
  if (contentType) headers.set('content-type', contentType);
  if (location) headers.set('location', location);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers.get(String(name).toLowerCase()) ?? null },
    arrayBuffer: async () => buffer,
  };
}

function stubFetch(handler) {
  const calls = [];
  global.fetch = jest.fn(async (url, options) => {
    calls.push({ url: String(url), options });
    return handler(String(url), options, calls.length);
  });
  return calls;
}

beforeEach(() => {
  assertSafeOutboundUrl.mockReset();
  assertSafeOutboundUrl.mockImplementation(async (url) => new URL(url));
});

afterAll(() => {
  global.fetch = originalFetch;
});

describe('inspectImages valid images', () => {
  test('a clean 1200px jpeg passes on amazon, noon and jumia', async () => {
    const jpg = await makeImage();
    stubFetch(() => makeResponse(jpg));
    for (const platform of ['amazon', 'noon', 'jumia']) {
      const res = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform });
      expect(res.blockers).toEqual([]);
      expect(res.warnings).toEqual([]);
    }
  });

  test('true pixel size, format and platform rules', async () => {
    const jpg800 = await makeImage({ width: 800, height: 800 });
    stubFetch(() => makeResponse(jpg800));
    const amazon800 = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(amazon800.blockers).toEqual([]);
    expect(amazon800.warnings.some((w) => w.message.includes('التكبير'))).toBe(true);

    const jpg400 = await makeImage({ width: 400, height: 400 });
    stubFetch(() => makeResponse(jpg400));
    const amazon400 = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(amazon400.blockers.some((b) => b.message.includes('الصورة رقم 1'))).toBe(true);

    const jumiaTall = await makeImage({ width: 400, height: 900 });
    stubFetch(() => makeResponse(jumiaTall));
    const jumia = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'jumia' });
    expect(jumia.blockers.some((b) => b.message.includes('500'))).toBe(true);

    const png = await makeImage({ width: 1200, height: 1200, format: 'png' });
    stubFetch(() => makeResponse(png, { contentType: 'image/png' }));
    const noonPng = await inspectImages({ images: ['https://cdn.example.com/a.png'], platform: 'noon' });
    expect(noonPng.blockers.some((b) => b.message.includes('JPG'))).toBe(true);

    const noonNarrow = await makeImage({ width: 600, height: 1000 });
    stubFetch(() => makeResponse(noonNarrow));
    const noon = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'noon' });
    expect(noon.blockers.some((b) => b.message.includes('660'))).toBe(true);
  });
});

describe('inspectImages fetch and decode failures', () => {
  test('4xx, non-image, undecodable and small files are blockers naming the image number', async () => {
    stubFetch(() => makeResponse(Buffer.alloc(0), { status: 404 }));
    const notFound = await inspectImages({ images: ['https://cdn.example.com/missing.jpg'], platform: 'amazon' });
    expect(notFound.blockers.some((b) => b.message.includes('الصورة رقم 1') && b.message.includes('404'))).toBe(true);

    stubFetch(() => makeResponse(Buffer.from('<html>no</html>'), { contentType: 'text/html' }));
    const html = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(html.blockers.some((b) => b.message.includes('ليست ملف صورة'))).toBe(true);

    stubFetch(() => makeResponse(Buffer.from('not a real image'.repeat(200)), { contentType: 'image/jpeg' }));
    const corrupt = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(corrupt.blockers.some((b) => b.message.includes('غير قابلة للقراءة') || b.message.includes('تالفة'))).toBe(true);

    const full = await makeImage({ width: 800, height: 800 });
    stubFetch(() => makeResponse(full.subarray(0, Math.floor(full.length / 3))));
    const truncated = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(truncated.blockers.some((b) => b.message.includes('الصورة رقم 1'))).toBe(true);

    stubFetch(() => makeResponse(Buffer.alloc(500, 7), { contentType: 'image/jpeg' }));
    const tiny = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(tiny.blockers.some((b) => b.message.includes('صغيرة جدًا'))).toBe(true);

    stubFetch(() => makeResponse(Buffer.alloc(10 * 1024 * 1024 + 10), { contentType: 'image/jpeg' }));
    const huge = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'noon' });
    expect(huge.blockers.some((b) => b.message.includes('10 ميجابايت'))).toBe(true);
    const hugeAmazon = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(hugeAmazon.blockers).toEqual([]);
    expect(hugeAmazon.warnings.some((w) => w.message.includes('10 ميجابايت'))).toBe(true);
  });

  test('a real image served as octet-stream is accepted', async () => {
    const image = await makeImage();
    stubFetch(() => makeResponse(image, { contentType: 'application/octet-stream' }));
    const res = await inspectImages({ images: ['https://cdn.example.com/a'], platform: 'amazon' });
    expect(res.blockers).toEqual([]);
  });

  test('5xx, timeout and DNS failures are warnings only', async () => {
    stubFetch(() => makeResponse(Buffer.alloc(0), { status: 503 }));
    const server = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(server.blockers).toEqual([]);
    expect(server.warnings).toHaveLength(1);

    stubFetch(() => { const err = new Error('The operation was aborted'); err.name = 'TimeoutError'; throw err; });
    const timeout = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(timeout.blockers).toEqual([]);
    expect(timeout.warnings).toHaveLength(1);

    assertSafeOutboundUrl.mockRejectedValueOnce(new Error('تعذر التحقق من نطاق الرابط الخارجي (DNS)'));
    stubFetch(() => makeResponse(Buffer.alloc(0)));
    const dns1 = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(dns1.blockers).toEqual([]);
    expect(dns1.warnings).toHaveLength(1);

    assertSafeOutboundUrl.mockImplementation(async (url) => new URL(url));
    stubFetch(() => { const err = new Error('getaddrinfo ENOTFOUND cdn.example.com'); err.code = 'ENOTFOUND'; throw err; });
    const dns2 = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(dns2.blockers).toEqual([]);
    expect(dns2.warnings).toHaveLength(1);
  });

  test('unsafe URL from the guard blocks and never throws', async () => {
    const err = new Error('غير مسموح بالاتصال بعناوين الشبكة الداخلية أو المحلية');
    err.statusCode = 400;
    assertSafeOutboundUrl.mockRejectedValueOnce(err);
    stubFetch(() => makeResponse(Buffer.alloc(0)));
    const res = await inspectImages({ images: ['https://intranet.local/a.jpg'], platform: 'amazon' });
    expect(res.blockers.some((b) => b.message.includes('غير مسموح'))).toBe(true);
    expect(await inspectImages()).toEqual({ blockers: [], warnings: [] });
    expect((await inspectImages({ images: 'oops', platform: 'amazon' })).blockers).toEqual([]);
  });
});

describe('inspectImages main image analysis, duplicates and limits', () => {
  test('non-white background warns on all platforms', async () => {
    const grayBg = await makeImage({ background: '#d0d0d0', boxColor: '#223344', boxRatio: 0.4 });
    stubFetch(() => makeResponse(grayBg));
    for (const platform of ['amazon', 'noon', 'jumia']) {
      const res = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform });
      expect(res.warnings.some((w) => w.message.includes('الخلفية'))).toBe(true);
    }
  });

  test('small product in the frame warns on amazon only', async () => {
    const small = await makeImage({ boxRatio: 0.18 });
    stubFetch(() => makeResponse(small));
    const amazon = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'amazon' });
    expect(amazon.warnings.some((w) => w.message.includes('صغير'))).toBe(true);
    const noon = await inspectImages({ images: ['https://cdn.example.com/a.jpg'], platform: 'noon' });
    expect(noon.warnings.some((w) => w.message.includes('صغير'))).toBe(false);
  });

  test('identical bytes warn as a duplicate image', async () => {
    const jpg = await makeImage({ boxColor: '#116655' });
    stubFetch(() => makeResponse(jpg));
    const res = await inspectImages({
      images: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
      platform: 'amazon',
    });
    expect(res.warnings.some((w) => w.message.includes('مكررة') && w.message.includes('1') && w.message.includes('2'))).toBe(true);
  });

  test('follows at most 3 redirects and re-checks safe URL on every hop', async () => {
    const jpg = await makeImage();
    const calls = stubFetch((url) => {
      if (url.endsWith('/1.jpg')) return makeResponse(Buffer.alloc(0), { status: 302, location: '/2.jpg', contentType: null });
      if (url.endsWith('/2.jpg')) return makeResponse(Buffer.alloc(0), { status: 302, location: '/3.jpg', contentType: null });
      if (url.endsWith('/3.jpg')) return makeResponse(Buffer.alloc(0), { status: 302, location: '/final.jpg', contentType: null });
      return makeResponse(jpg);
    });
    const ok = await inspectImages({ images: ['https://cdn.example.com/1.jpg'], platform: 'amazon' });
    expect(ok.blockers).toEqual([]);
    expect(calls).toHaveLength(4);
    expect(assertSafeOutboundUrl).toHaveBeenCalledTimes(4);
    expect(calls[0].options.redirect).toBe('manual');

    assertSafeOutboundUrl.mockReset();
    assertSafeOutboundUrl.mockImplementation(async (url) => new URL(url));
    const tooMany = stubFetch((url) => makeResponse(Buffer.alloc(0), {
      status: 302,
      location: Number((url.match(/\/(\d+)\.jpg/) || [])[1] || 0) >= 4 ? '/final.jpg' : `/${Number((url.match(/\/(\d+)\.jpg/) || [])[1] || 0) + 1}.jpg`,
      contentType: null,
    }));
    const failed = await inspectImages({ images: ['https://cdn.example.com/1.jpg'], platform: 'amazon' });
    expect(failed.blockers).toHaveLength(1);
    expect(tooMany).toHaveLength(4);

    assertSafeOutboundUrl.mockReset();
    assertSafeOutboundUrl.mockImplementation(async (url) => {
      if (url.includes('evil')) {
        const err = new Error('غير مسموح');
        err.statusCode = 400;
        throw err;
      }
      return new URL(url);
    });
    const redirectCalls = stubFetch(() => makeResponse(Buffer.alloc(0), { status: 302, location: 'https://evil.example.com/x.jpg', contentType: null }));
    const blocked = await inspectImages({ images: ['https://cdn.example.com/1.jpg'], platform: 'amazon' });
    expect(blocked.blockers).toHaveLength(1);
    expect(redirectCalls).toHaveLength(1);
    expect(assertSafeOutboundUrl).toHaveBeenCalledTimes(2);
  });

  test('only the first 9 images are inspected', async () => {
    const jpg = await makeImage();
    const calls = stubFetch(() => makeResponse(jpg));
    const images = Array.from({ length: 10 }, (_, i) => `https://cdn.example.com/${i}.jpg`);
    await inspectImages({ images, platform: 'amazon' });
    expect(calls).toHaveLength(9);
  });
});
