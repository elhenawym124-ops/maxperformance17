/**
 * @module telegramTokenCrypto
 * @description Encrypts/decrypts Telegram BotFather tokens at rest using `fieldEncryption` (`enc:v1:...`)
 * while remaining backward-compatible with legacy plaintext rows, and detects/redacts raw tokens in text.
 */
'use strict';

const { encryptField, decryptField } = require('./fieldEncryption');

const TELEGRAM_BOT_TOKEN_EXACT_RE = /^\d{6,12}:[A-Za-z0-9_-]{30,}$/;
const TELEGRAM_BOT_TOKEN_INLINE_RE = /\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/g;

function encryptBotToken(token) {
  const clean = String(token || '').trim();
  if (!clean) return clean;
  if (clean.startsWith('enc:v1:')) return clean;
  return encryptField(clean);
}

function decryptBotToken(storedToken) {
  if (!storedToken || typeof storedToken !== 'string') return storedToken;
  return decryptField(storedToken);
}

function isValidTelegramBotTokenFormat(token) {
  return TELEGRAM_BOT_TOKEN_EXACT_RE.test(String(token || '').trim());
}

function containsTelegramBotToken(text) {
  if (!text || typeof text !== 'string') return false;
  TELEGRAM_BOT_TOKEN_INLINE_RE.lastIndex = 0;
  return TELEGRAM_BOT_TOKEN_INLINE_RE.test(text);
}

function redactTelegramTokens(text) {
  if (!text || typeof text !== 'string') return text;
  TELEGRAM_BOT_TOKEN_INLINE_RE.lastIndex = 0;
  return text.replace(TELEGRAM_BOT_TOKEN_INLINE_RE, '[REDACTED_TELEGRAM_TOKEN]');
}

module.exports = {
  encryptBotToken,
  decryptBotToken,
  isValidTelegramBotTokenFormat,
  containsTelegramBotToken,
  redactTelegramTokens,
};
