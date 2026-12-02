const {
  validateTarget,
  validatePost,
  platformRule,
  isVideo,
} = require('../../services/social/socialValidation');

const { describe, it } =
  typeof global.describe === 'function' && typeof global.it === 'function'
    ? { describe: global.describe, it: global.it }
    : require('node:test');
const assert = require('node:assert');

describe('socialValidation', () => {
  it('exposes the documented limits', () => {
    assert.strictEqual(platformRule('instagram').maxText, 2200);
    assert.strictEqual(platformRule('x'), null);
  });

  it('requires media on Instagram and video on TikTok/YouTube', () => {
    assert.ok(validateTarget('INSTAGRAM', { body: 'نص' }).some((e) => e.includes('صورة')));
    assert.ok(
      validateTarget('TIKTOK', { body: 'نص', mediaUrls: ['/a.jpg'] }).some((e) =>
        e.includes('فيديو')
      )
    );
    assert.deepStrictEqual(
      validateTarget('YOUTUBE', { body: 'نص', mediaUrls: ['/a.mp4'] }),
      []
    );
  });

  it('rejects text over the platform limit', () => {
    const errors = validateTarget('TELEGRAM', { body: 'x'.repeat(4097) });
    assert.ok(errors.some((e) => e.includes('4096')));
  });

  it('rejects too many attachments', () => {
    const errors = validateTarget('WHATSAPP', {
      body: 'نص',
      mediaUrls: ['a.jpg', 'b.jpg'],
    });
    assert.ok(errors.some((e) => e.includes('الحد الأقصى 1')));
  });

  it('deduplicates platform checks across targets', () => {
    const errors = validatePost({
      body: '',
      mediaUrls: [],
      targets: [
        { platform: 'INSTAGRAM' },
        { platform: 'INSTAGRAM' },
        { platform: 'FACEBOOK' },
      ],
    });
    assert.ok(errors.length >= 1);
    assert.strictEqual(errors.filter((e) => e.startsWith('إنستجرام')).length, 1);
  });

  it('detects video URLs', () => {
    assert.strictEqual(isVideo('/x/a.MP4?x=1'), true);
    assert.strictEqual(isVideo('/x/a.jpg'), false);
  });
});
