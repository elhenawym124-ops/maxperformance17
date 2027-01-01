'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const { ORDER_EVENT_ACTIONS } = require('../orderEventLogger');
const { getStartOfDayInTimezone, getEndOfDayInTimezone, getDateStringInTimezone } = require('../../utils/dateUtils');
const { rejectReasonLabel, parseObject, OUT_STATUSES, upper } = require('./policy');

const { CANCEL_ASKED, CANCEL_ANSWERED, CANCEL_REASON } = ORDER_EVENT_ACTIONS;

const counted = (labels) => {
  const counts = new Map();
  labels.forEach((label) => counts.set(label, (counts.get(label) || 0) + 1));
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
};

const rangeOf = (month, timezone) => {
  const day = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? `${month}-01` : `${getDateStringInTimezone(new Date(), timezone).slice(0, 7)}-01`;
  const [year, number] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  return { month: day.slice(0, 7), gte: getStartOfDayInTimezone(day, timezone), lte: getEndOfDayInTimezone(last, timezone) };
};

/** One month: cancels that came during preparation, and what customers chose when WhatsApp asked them first. */
const monthlyCancels = async ({ prisma = getSharedPrismaClient(), companyId, month }) => {
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
  const { month: shown, gte, lte } = rangeOf(month, company?.timezone);
  const [requests, events] = await Promise.all([
    prisma.orderPreparationRequest.findMany({
      where: { companyId, type: 'CANCEL', status: { in: ['PENDING', 'APPROVED', 'REJECTED'] }, createdAt: { gte, lte } },
      select: { status: true, rejectCode: true, order: { select: { status: true } } },
    }),
    prisma.activityLog.findMany({
      where: { companyId, action: { in: [CANCEL_ASKED, CANCEL_ANSWERED, CANCEL_REASON] }, createdAt: { gte, lte } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { action: true, targetId: true, metadata: true },
    }),
  ]);

  // Approved, and the parcel really stayed.
  const stopped = requests.filter((row) => row.status === 'APPROVED' && !OUT_STATUSES.has(upper(row.order?.status)));
  const rejected = requests.filter((row) => row.status === 'REJECTED');

  const last = new Map();
  const reasons = new Map();
  for (const event of events) {
    const said = parseObject(event.metadata);
    if (event.action === CANCEL_REASON) reasons.set(event.targetId, said.reason);
    else last.set(event.targetId, event.action === CANCEL_ASKED ? 'WAITING' : said.outcome);
  }
  const outcomes = [...last.values()].filter((outcome) => outcome !== 'NOT_SENT');
  const count = (...names) => outcomes.filter((outcome) => names.includes(outcome)).length;
  const { REASONS } = require('../whatsapp/cancelOffer');

  return {
    month: shown,
    preparation: {
      total: requests.length,
      stopped: stopped.length,
      rejected: rejected.length,
      waiting: requests.filter((row) => row.status === 'PENDING').length,
      shippedAnyway: requests.length - stopped.length - rejected.length - requests.filter((row) => row.status === 'PENDING').length,
      reasons: counted(rejected.map((row) => rejectReasonLabel('CANCEL', row.rejectCode) || 'سبب تاني')),
    },
    whatsapp: {
      asked: outcomes.length,
      changed: count('CHANGE'),
      postponed: count('LATER'),
      kept: count('KEPT', 'WROTE'),
      cancelled: count('CANCELLED', 'NO_ANSWER'),
      reasons: counted([...reasons.values()].map((code) => REASONS[code] || REASONS.OTHER)),
    },
  };
};

module.exports = { monthlyCancels };
