'use strict';

const HOUR_MS = 60 * 60 * 1000;

/** What can go wrong with an order, and how long the first answer may take. */
const KINDS = {
  LATE: { label: 'الشحنة متأخرة', hours: 24 },
  EXCHANGE: { label: 'مقاس أو استبدال', hours: 24 },
  DAMAGED: { label: 'تالف أو ناقص', hours: 12 },
  RETURN: { label: 'مرتجع', hours: 24 },
  COURIER: { label: 'مشكلة مع المندوب', hours: 12 },
  MONEY: { label: 'مشكلة في الفلوس', hours: 12 },
  OTHER: { label: 'مشكلة تانية', hours: 24 },
};

/** Who a ticket can wait for, and after how long somebody has to ask again. */
const WAITING_FOR = {
  CUSTOMER: { label: 'العميل', hours: 48 },
  CARRIER: { label: 'شركة الشحن', hours: 24 },
  WAREHOUSE: { label: 'المخزن', hours: 24 },
};

/** The answer a ticket waited for arrived: this long to act on it. */
const AFTER_ANSWER_HOURS = 4;

const OPEN_STATUSES = ['NEW', 'WORKING', 'WAITING'];
const SOURCES = ['STAFF', 'CHAT'];
const LINK_KINDS = ['RETURN', 'EXCHANGE', 'CARRIER'];
const MANAGER_ROLES = ['MANAGER', 'COMPANY_ADMIN', 'OWNER'];

const inHours = (hours, now = Date.now()) => new Date(now + hours * HOUR_MS);
const isOpen = (ticket) => OPEN_STATUSES.includes(ticket.status);

const fail = (message, statusCode = 400, code = null) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (code) error.code = code;
  return error;
};

/** Trimmed text of at most `max` characters, or null. */
const cleanText = (value, max = 1000) => {
  const text = typeof value === 'string' ? value.trim().slice(0, max) : '';
  return text || null;
};

module.exports = {
  KINDS, WAITING_FOR, AFTER_ANSWER_HOURS, OPEN_STATUSES, SOURCES, LINK_KINDS, MANAGER_ROLES,
  inHours, isOpen, fail, cleanText,
};
