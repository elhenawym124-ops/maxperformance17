const facebookAdapter = require('./facebookAdapter');
const instagramAdapter = require('./instagramAdapter');
const tiktokAdapter = require('./tiktokAdapter');
const youtubeAdapter = require('./youtubeAdapter');
const telegramAdapter = require('./telegramAdapter');
const whatsappAdapter = require('./whatsappAdapter');

const ADAPTERS = {
  FACEBOOK: facebookAdapter,
  INSTAGRAM: instagramAdapter,
  TIKTOK: tiktokAdapter,
  YOUTUBE: youtubeAdapter,
  TELEGRAM: telegramAdapter,
  WHATSAPP: whatsappAdapter,
};

function getAdapter(platform) {
  return ADAPTERS[platform] || null;
}

module.exports = { ADAPTERS, getAdapter };
