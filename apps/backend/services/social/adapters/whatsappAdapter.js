/**
 * WhatsApp adapter — reuses the existing WhatsAppMessageHandler (Baileys sessions),
 * so no new WhatsApp transport is introduced here.
 * targetRef format: "<whatsAppSessionId>|<jid>"  (jid may be a group: ...@g.us)
 */

const whatsAppMessageHandler = require('../../whatsapp/WhatsAppMessageHandler');
const { toPublicUrl, isVideoUrl, normalizeMediaList } = require('../utils');

function extractMessageId(result) {
  return result?.key?.id || result?.messageId || result?.id || null;
}

async function publish({ target, post }) {
  const [sessionId, jid] = String(target.targetRef || '').split('|');
  if (!sessionId || !jid) {
    throw new Error('هدف واتساب غير صالح، أعد اختيار المحادثة أو الجروب');
  }

  const text = post.body || post.linkUrl || '';
  const media = normalizeMediaList(post.mediaUrls).map(toPublicUrl).filter(Boolean);

  let result;
  if (media.length && isVideoUrl(media[0])) {
    result = await whatsAppMessageHandler.sendVideo(sessionId, jid, media[0], text);
  } else if (media.length) {
    result = await whatsAppMessageHandler.sendImage(sessionId, jid, media[0], text);
  } else {
    result = await whatsAppMessageHandler.sendText(sessionId, jid, text || ' ');
  }

  return { externalId: extractMessageId(result), permalink: null };
}

module.exports = { platform: 'WHATSAPP', publish };
