// Cuts one product photo out of its background and puts it on white. Runs as its own process
// (see productImageIsolation.js) so the model's memory goes back to the server when it ends.
// node productImageIsolationWorker.js <input> <output.jpg> <model.onnx>  -> one JSON line on stdout
const sharp = require('sharp');

const MODEL_SIZE = 1024;
const MAX_SIDE = 2000;
const MIN_SIDE = 1000;
const FILL = 0.88;
const PIXELS = MODEL_SIZE * MODEL_SIZE;

/** The product mask of the photo as it is, and of its mirror image turned back: a sure cut gives the same one twice. */
async function predictMasks(rgb, width, height, modelPath) {
  const ort = require('onnxruntime-node');
  const session = await ort.InferenceSession.create(modelPath, { intraOpNumThreads: 2, enableCpuMemArena: false });
  const small = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .resize(MODEL_SIZE, MODEL_SIZE, { fit: 'fill' }).raw().toBuffer();
  const input = new Float32Array(3 * PIXELS);
  const masks = [];
  for (const mirrored of [false, true]) {
    const place = (i) => (mirrored ? i - 2 * (i % MODEL_SIZE) + MODEL_SIZE - 1 : i);
    for (let i = 0; i < PIXELS; i += 1) {
      for (let c = 0; c < 3; c += 1) input[c * PIXELS + place(i)] = small[i * 3 + c] / 255 - 0.5;
    }
    const tensor = new ort.Tensor('float32', input, [1, 3, MODEL_SIZE, MODEL_SIZE]);
    const out = await session.run({ [session.inputNames[0]]: tensor }, [session.outputNames[0]]);
    const values = out[session.outputNames[0]].data;
    let min = Infinity;
    let max = -Infinity;
    for (const value of values) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
    const mask = Buffer.alloc(PIXELS);
    for (let i = 0; i < PIXELS; i += 1) mask[i] = Math.round((255 * (values[place(i)] - min)) / (max - min || 1));
    masks.push(mask);
  }
  return masks;
}

/** Share of the product area that two masks agree on, 0 to 1. */
function agreement(first, second) {
  let both = 0;
  let either = 0;
  for (let i = 0; i < first.length; i += 1) {
    const a = first[i] > 127;
    const b = second[i] > 127;
    if (a && b) both += 1;
    if (a || b) either += 1;
  }
  return either ? both / either : 0;
}

/** Erases faint or tiny pieces that are not joined to the product: shadow lines, crumbs of the background. */
function dropLeftovers(mask, size = MODEL_SIZE) {
  const label = new Int32Array(mask.length);
  const stack = new Int32Array(mask.length);
  const pieces = [null];
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] < 10 || label[start]) continue;
    const id = pieces.length;
    let top = 0;
    let solid = 0;
    stack[top++] = start;
    label[start] = id;
    while (top) {
      const at = stack[--top];
      if (mask[at] >= 230) solid += 1;
      const x = at % size;
      for (const next of [x ? at - 1 : -1, x < size - 1 ? at + 1 : -1, at - size, at + size]) {
        if (next < 0 || next >= mask.length || label[next] || mask[next] < 10) continue;
        label[next] = id;
        stack[top++] = next;
      }
    }
    pieces.push(solid);
  }
  const largest = Math.max(1, ...pieces.slice(1));
  for (let i = 0; i < mask.length; i += 1) {
    if (!label[i] || pieces[label[i]] < largest * 0.02) mask[i] = 0;
  }
  return mask;
}

/** solid: share of the photo that is clearly product. faded: wide see-through areas, compared with solid. */
function measure(mask, size = MODEL_SIZE) {
  const reach = 6;
  const sums = new Int32Array((size + 1) * (size + 1));
  let solid = 0;
  const touches = { left: 0, top: 0, right: 0, bottom: 0 };
  for (let y = 0; y < size; y += 1) {
    let row = 0;
    for (let x = 0; x < size; x += 1) {
      const value = mask[y * size + x];
      if (value >= 230) solid += 1;
      if (value >= 128) {
        if (x < 2) touches.left += 1;
        if (x > size - 3) touches.right += 1;
        if (y < 2) touches.top += 1;
        if (y > size - 3) touches.bottom += 1;
      }
      row += value >= 20 && value < 230 ? 1 : 0;
      sums[(y + 1) * (size + 1) + x + 1] = sums[y * (size + 1) + x + 1] + row;
    }
  }
  let faded = 0;
  const window = (2 * reach + 1) ** 2;
  for (let y = reach; y < size - reach; y += 1) {
    for (let x = reach; x < size - reach; x += 1) {
      const a = (y - reach) * (size + 1) + x - reach;
      const b = (y + reach + 1) * (size + 1) + x - reach;
      const count = sums[b + 2 * reach + 1] - sums[b] - sums[a + 2 * reach + 1] + sums[a];
      if (count >= window * 0.9) faded += 1;
    }
  }
  return {
    solid: solid / mask.length,
    faded: solid ? faded / solid : 1,
    cropped: Object.values(touches).some((count) => count > size * 0.02),
  };
}

async function compose(rgb, width, height, mask, output) {
  const alpha = await sharp(mask, { raw: { width: MODEL_SIZE, height: MODEL_SIZE, channels: 1 } })
    .resize(width, height, { fit: 'fill', kernel: 'cubic' }).toColourspace('b-w').raw().toBuffer();
  const count = width * height;
  // The edge takes the product's own colour, spread outwards, instead of the old background's.
  const known = Buffer.alloc(count);
  const colour = Buffer.alloc(count * 3);
  for (let i = 0; i < count; i += 1) {
    if (alpha[i] <= 242) continue;
    known[i] = 255;
    rgb.copy(colour, i * 3, i * 3, i * 3 + 3);
  }
  const sigma = Math.max(2, width / 400);
  const spreadColour = await sharp(colour, { raw: { width, height, channels: 3 } }).blur(sigma).raw().toBuffer();
  const spreadKnown = await sharp(known, { raw: { width, height, channels: 1 } })
    .blur(sigma).toColourspace('b-w').raw().toBuffer();
  const out = Buffer.alloc(count * 3, 255);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let i = 0; i < count; i += 1) {
    let cover = alpha[i] / 255;
    if (cover < 0.04) continue;
    if (cover > 0.96) cover = 1;
    if (cover > 0.1) {
      const x = i % width;
      const y = Math.floor(i / width);
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
    for (let c = 0; c < 3; c += 1) {
      const at = i * 3 + c;
      const value = cover < 1 && spreadKnown[i] > 12 ? Math.min(255, (spreadColour[at] * 255) / spreadKnown[i]) : rgb[at];
      out[at] = Math.round(value * cover + 255 * (1 - cover));
    }
  }
  const cutWidth = right - left + 1;
  const cutHeight = bottom - top + 1;
  const side = Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.ceil(Math.max(cutWidth, cutHeight) / FILL)));
  const box = Math.round(side * FILL);
  const cut = await sharp(out, { raw: { width, height, channels: 3 } })
    .extract({ left, top, width: cutWidth, height: cutHeight })
    .resize(box, box, { fit: 'inside' }).png().toBuffer();
  await sharp({ create: { width: side, height: side, channels: 3, background: '#fff' } })
    .composite([{ input: cut, gravity: 'centre' }])
    .withMetadata({ density: 72 })
    .jpeg({ quality: 94, chromaSubsampling: '4:4:4' })
    .toFile(output);
  return { enlarged: box / Math.max(cutWidth, cutHeight) };
}

async function main([input, output, modelPath]) {
  const { data: rgb, info } = await sharp(input, { limitInputPixels: 60000000 })
    .rotate()
    .flatten({ background: '#fff' })
    .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [mask, mirrored] = (await predictMasks(rgb, info.width, info.height, modelPath)).map((one) => dropLeftovers(one));
  const quality = { ...measure(mask), agreement: agreement(mask, mirrored) };
  if (quality.solid > 0) Object.assign(quality, await compose(rgb, info.width, info.height, mask, output));
  return quality;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (quality) => { process.stdout.write(`${JSON.stringify(quality)}\n`); },
    (error) => { process.stderr.write(`${error?.stack || error}\n`); process.exit(1); },
  );
}

module.exports = { agreement, dropLeftovers, measure };
