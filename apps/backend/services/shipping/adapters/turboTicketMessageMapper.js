'use strict';

const crypto = require('crypto');

function hashMessage(body, sentAt) {
  return crypto.createHash('sha256').update(`${body || ''}|${sentAt || ''}`).digest('hex');
}

/**
 * /show messages carry only the sender's `user` (no client flag), so the carrier's
 * staff and its bot are recognised by identity. Everyone else is the merchant.
 */
function isCarrierUser(user, agentId = null) {
  if (!user || typeof user !== 'object') return false;
  if (agentId !== null && agentId !== undefined && String(user.id) === String(agentId)) return true;
  const email = String(user.email || '').toLowerCase();
  const name = String(user.name || '').toLowerCase();
  return (
    String(user.username || '').toLowerCase() === 'ai_customer_service' ||
    email.endsWith('@turbo.info') ||
    email.includes('algoistic.com') ||
    ['ai customer', 'خدمة العملاء', 'الدعم الفني'].some((label) => name.includes(label))
  );
}

function isTicketClosed(ticket) {
  if (!ticket || typeof ticket !== 'object') return false;
  return ticket.is_closed === true || (ticket.status?.value ?? ticket.status) === 'closed';
}

/**
 * Turbo flags the sender with different primitives depending on the endpoint:
 * /log returns numeric 1/0, /show returns "1"/"0" strings, and some payloads
 * use booleans. Treat all of them as the merchant's own message — otherwise a
 * store message is stored as INBOUND and fires a bogus "carrier replied"
 * notification (live ticket 3180128, 2026-12-03).
 */
function isClientMessage(log, agentId = null) {
  if (!log || typeof log !== 'object') return false;
  const raw = log.is_client_message !== undefined ? log.is_client_message
    : log.is_client !== undefined ? log.is_client
    : log.isClient;
  if (raw === true) return true;
  if ((raw === null || raw === undefined) && !log.sender_type && !log.from && log.user) {
    return !isCarrierUser(log.user, agentId);
  }
  if (raw === false || raw === null || raw === undefined) {
    return log.sender_type === 'client' || log.from === 'client';
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'client') return true;
  return log.sender_type === 'client' || log.from === 'client';
}

function mapTurboTicketMessage(log, agentId = null) {
  if (!log || typeof log !== 'object') return null;

  const body = String(log.content || log.message || log.notes || log.body || log.text || '').trim();
  if (!body) return null;

  const isClient = isClientMessage(log, agentId);
  const sentAtStr = log.created_at || log.createdAt || log.sent_at || null;
  const sentAt = sentAtStr ? new Date(sentAtStr) : new Date();
  const externalId = log.id ? String(log.id) : hashMessage(body, sentAt.toISOString());
  const authorName = log.user_name || log.author || log.sender_name || (isClient ? 'المتجر' : 'شركة الشحن (Turbo)');

  return {
    externalId,
    body,
    direction: isClient ? 'OUTBOUND' : 'INBOUND',
    authorName,
    sentAt,
  };
}

module.exports = { hashMessage, isCarrierUser, isClientMessage, isTicketClosed, mapTurboTicketMessage };
