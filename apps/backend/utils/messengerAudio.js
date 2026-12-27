const { execFile } = require('child_process');
const fs = require('fs/promises');
const path = require('path');
const { promisify } = require('util');

const run = promisify(execFile);
const PLAYABLE = /^audio\/(mpeg|mp3|mp4|x-m4a|aac|wav|x-wav|wave)$/;

/**
 * Messenger plays mp3, m4a, aac and wav. Phones and browsers record webm or ogg, so those become m4a.
 * Returns null when the file can go out as it is.
 */
async function toMessengerAudio(filePath, mimeType) {
  const type = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (!type.startsWith('audio/') || PLAYABLE.test(type)) return null;

  const output = `${filePath.slice(0, filePath.length - path.extname(filePath).length)}.m4a`;
  await run('ffmpeg', ['-y', '-i', filePath, '-vn', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', output], { timeout: 30000 });
  await fs.unlink(filePath).catch(() => {});
  return { filename: path.basename(output), size: (await fs.stat(output)).size, mimetype: 'audio/mp4' };
}

module.exports = { toMessengerAudio };
