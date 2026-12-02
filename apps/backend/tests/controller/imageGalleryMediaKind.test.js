const { mediaKind } = require('../../controller/imageGalleryController');

const { describe, it } =
  typeof global.describe === 'function' && typeof global.it === 'function'
    ? { describe: global.describe, it: global.it }
    : require('node:test');
const assert = require('node:assert');

describe('imageGalleryController.mediaKind', () => {
  it('classifies images and videos by mime type', () => {
    assert.strictEqual(mediaKind('image/webp'), 'image');
    assert.strictEqual(mediaKind('video/mp4'), 'video');
    assert.strictEqual(mediaKind('application/pdf'), 'other');
    assert.strictEqual(mediaKind(null), 'other');
  });
});
