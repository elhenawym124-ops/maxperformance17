/**
 * Telegram adapter — publishes to a channel/group/chat where the company bot is a member.
 * targetRef format: "<telegramConfigId>|<chatId>"
 */

const axios = require('axios');
const { getSharedPrismaClient } = require('../../sharedDatabase');
const { toPublicUrl, isVideoUrl, normalizeMediaList, extractError } = require('../utils');
const { decryptBotToken } = require('../../../utils/telegramTokenCrypto');

const CAPTION_LIMIT = 1000;
const TEXT_LIMIT = 4000;

function permalinkFor(chatId) {
  if (!chatId) return null;
  if (chatId.startsWith('@')) return `https://t.me/${chatId.slice(1)}`;
  if (chatId.startsWith('-100')) return `https://t.me/c/${chatId.slice(4)}`;
  return null;
}

// Bot API expects channel/supergroup IDs prefixed with -100; GramJS stores the raw ID.
function normalizeChatId(chatId) {
  const value = String(chatId || '').trim();
  if (!value) return value;
  if (value.startsWith('@') || value.startsWith('-')) return value;
  if (/^\d+$/.test(value)) return `-100${value}`;
  return value;
}

function buildMethod(post, chatId, media) {
  const text = (post.body || '').slice(0, TEXT_LIMIT);
  const caption = (post.body || '').slice(0, CAPTION_LIMIT);

  if (media.length && isVideoUrl(media[0])) {
    return { method: 'sendVideo', payload: { chat_id: chatId, video: media[0], caption } };
  }
  if (media.length) {
    return { method: 'sendPhoto', payload: { chat_id: chatId, photo: media[0], caption } };
  }
  return {
    method: 'sendMessage',
    payload: {
      chat_id: chatId,
      text: text || (post.linkUrl || ''),
      link_preview_options: { is_disabled: false },
    },
  };
}

async function publish({ companyId, target, post }) {
  const [configId, rawChatId] = String(target.targetRef || '').split('|');
  if (!configId || !rawChatId) {
    throw new Error('هدف تلجرام غير صالح، أعد اختيار القناة أو الجروب');
  }
  const chatId = normalizeChatId(rawChatId);

  const db = getSharedPrismaClient();
  const config = await db.telegramConfig.findFirst({
    where: { id: configId, companyId, isActive: true },
  });
  const botToken = decryptBotToken(config?.botToken);
  if (!botToken) {
    throw new Error('بوت تلجرام غير متصل أو غير مفعّل لهذه الشركة');
  }

  const media = normalizeMediaList(post.mediaUrls).map(toPublicUrl).filter(Boolean);
  const { method, payload } = buildMethod(post, chatId, media);

  const response = await axios.post(`https://api.telegram.org/bot${botToken}/${method}`, payload, {
    timeout: 45000,
  });

  if (!response.data?.ok) {
    throw new Error(extractError({ response }, 'رفض تلجرام نشر الرسالة'));
  }

  const messageId = response.data?.result?.message_id;
  return { externalId: messageId ? String(messageId) : null, permalink: permalinkFor(chatId) };
}

module.exports = { platform: 'TELEGRAM', publish };
