const { agreement, dropLeftovers, measure } = require('../services/productImageIsolationWorker');

const SIZE = 200;

function maskWith(...boxes) {
  const mask = Buffer.alloc(SIZE * SIZE);
  boxes.forEach(([x0, y0, x1, y1, value]) => {
    for (let y = y0; y < y1; y += 1) mask.fill(value, y * SIZE + x0, y * SIZE + x1);
  });
  return mask;
}

test('a clean cut is not faded and not cropped', () => {
  const quality = measure(maskWith([50, 50, 150, 150, 255]), SIZE);
  expect(quality.solid).toBeCloseTo(0.25);
  expect(quality.faded).toBe(0);
  expect(quality.cropped).toBe(false);
});

test('a product that half disappeared is above the limit that refuses it', () => {
  const quality = measure(maskWith([50, 50, 150, 100, 255], [50, 100, 150, 150, 90]), SIZE);
  expect(quality.faded).toBeGreaterThan(0.1);
});

test('a product cut by the edge of the photo is reported', () => {
  expect(measure(maskWith([0, 50, 100, 150, 255]), SIZE).cropped).toBe(true);
});

test('faint and tiny pieces apart from the product are erased, a second product is kept', () => {
  const mask = dropLeftovers(
    maskWith([20, 20, 80, 80, 255], [120, 20, 180, 80, 255], [20, 120, 80, 180, 90], [120, 120, 124, 124, 255]),
    SIZE,
  );
  expect(mask[50 * SIZE + 50]).toBe(255);
  expect(mask[50 * SIZE + 150]).toBe(255);
  expect(mask[150 * SIZE + 50]).toBe(0);
  expect(mask[122 * SIZE + 122]).toBe(0);
});

test('two different answers for the same photo do not agree', () => {
  const whole = maskWith([50, 50, 150, 150, 255]);
  expect(agreement(whole, whole)).toBe(1);
  expect(agreement(whole, maskWith([50, 50, 150, 100, 255]))).toBeCloseTo(0.5);
  expect(agreement(maskWith(), maskWith())).toBe(0);
});
