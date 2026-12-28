/** Booking faults found on codetreps, 2026-12-28: lost phones, finished events, wrong customer. */
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));
jest.mock('../../services/educationDemoDayService', () => ({
  ...jest.requireActual('../../services/educationDemoDayService'),
  ensureTablesExist: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../services/educationAuditService', () => ({ logEducationEvent: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../services/educationNotificationService', () => ({
  notifyDemoDayRegistered: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock('../../services/educationDemoLeadDistributionService', () => ({
  autoAssignDemoLead: jest.fn().mockResolvedValue({ assigned: false }),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const controller = require('../../controller/educationDemoDayController');
const { markAttendance } = require('../../controller/educationDemoDayAttendanceController');
const {
  cleanDemoPhone, isSameChildName, isUsableDemoPhone, parseDemoAge, resolveEventOffer,
} = require('../../services/educationDemoBookingRules');

const HOUR = 60 * 60 * 1000;
const inHours = (h) => new Date(Date.now() + h * HOUR);
const response = () => {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};
const user = { id: 'staff-1', role: 'OWNER', companyId: 'comp-1' };

/** Small in-memory store: one event, customers, conversations, inserted attendees. */
function store({ event = {}, customers = [], conversations = [], attendees = [] } = {}) {
  const db = {
    event: { id: 'demo-1', companyId: 'comp-1', title: 'ديمو', status: 'SCHEDULED', scheduledAt: inHours(48), durationMinutes: 60, ...event },
    customers: customers.map((c) => ({ companyId: 'comp-1', ...c })),
    attendees,
    students: [],
  };
  const norm = (v) => String(v || '').replace(/\D/g, '').slice(-10);
  getSharedPrismaClient.mockReturnValue({
    $queryRawUnsafe: jest.fn(async (sql) => {
      if (sql.includes('FROM "education_demo_days"')) return [db.event];
      if (sql.includes('AS remaining')) {
        return [{ remaining: db.attendees.filter((a) => ['REGISTERED', 'CONFIRMED'].includes(a.attendanceStatus)).length }];
      }
      return [];
    }),
    $executeRawUnsafe: jest.fn(async (sql, ...p) => {
      if (sql.includes('INSERT INTO "education_demo_attendees"')) {
        db.attendees.push({ id: p[0], customerId: p[3], studentName: p[4], phone: p[6], age: p[9], convertedStudentId: p[11], sourceChannel: p[18] });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_attendees"')) {
        const rows = db.attendees.filter((a) => p[3].includes(a.id) && a.attendanceStatus !== 'CANCELLED');
        rows.forEach((a) => { a.attendanceStatus = p[0]; });
        return rows.length;
      }
      if (sql.includes('UPDATE "education_demo_days"')) db.event.status = 'COMPLETED';
      return 1;
    }),
    conversation: { findFirst: jest.fn(async ({ where }) => conversations.find((c) => c.id === where.id)
      || (where.customerId && conversations.filter((c) => c.customerId === where.customerId).pop()) || null) },
    customer: {
      findFirst: jest.fn(async ({ where }) => {
        if (where.id) return db.customers.find((c) => c.id === where.id) || null;
        const wanted = JSON.stringify(where).match(/1[0125]\d{8}/)?.[0];
        return db.customers.find((c) => wanted && norm(c.phone) === wanted) || null;
      }),
      create: jest.fn(async ({ data }) => { const row = { id: `new-${db.customers.length}`, ...data }; db.customers.push(row); return row; }),
      update: jest.fn(async ({ where, data }) => Object.assign(db.customers.find((c) => c.id === where.id), data)),
    },
    educationStudent: { create: jest.fn(async ({ data }) => { db.students.push(data); return data; }) },
  });
  return db;
}

const book = async (body) => {
  const res = response();
  await controller.registerAttendee({ user, params: { id: 'demo-1' }, body }, res);
  return res;
};

describe('booking rules', () => {
  test('a phone typed in Arabic digits is kept, not emptied', () => {
    expect(cleanDemoPhone('٠١٢ ٠٧١٢٣٤٦٧')).toBe('01207123467');
    expect(isUsableDemoPhone(cleanDemoPhone('رقمي'))).toBe(false);
    expect(parseDemoAge('٩ سنين')).toBe(9);
  });

  test('a child written with a shorter name is the same child, a brother is not', () => {
    expect(isSameChildName('عمر', 'عمر أحمد محمد')).toBe(true);
    expect(isSameChildName('حمزة عبدالفتاح فوزي', 'حمزة عبد الفتاح فوزي')).toBe(true);
    expect(isSameChildName('كريس مينا', 'كيروس مينا')).toBe(false);
    expect(isSameChildName('ادم احمد', 'ادم محمد')).toBe(false);
    expect(isSameChildName('', 'عمر')).toBe(false);
  });

  test('a paid camp needs a price and free events never carry one', () => {
    expect(resolveEventOffer({ eventType: 'CAMP' })).toHaveProperty('error');
    expect(resolveEventOffer({ eventType: 'camp', price: '1500' })).toEqual({ eventType: 'CAMP', price: 1500 });
    expect(resolveEventOffer({ eventType: 'WEBINAR', price: 100 })).toEqual({ eventType: 'WEBINAR', price: null });
    expect(resolveEventOffer({}, { eventType: 'CAMP', price: 1500 })).toEqual({ eventType: 'CAMP', price: 1500 });
    expect(resolveEventOffer({ eventType: 'PARTY' })).toHaveProperty('error');
  });
});

describe('registerAttendee', () => {
  test('saves the Arabic-digit phone and the real age, and opens no student record', async () => {
    const db = store();
    const res = await book({ studentName: 'سليم', guardianName: 'ولي أمر', phone: '٠١٢٠٧١٢٣٤٦٧', age: 7 });
    expect(res.statusCode).toBe(201);
    expect(db.attendees[0]).toMatchObject({ phone: '01207123467', age: 7, convertedStudentId: null });
    expect(db.students).toHaveLength(0);
  });

  test('refuses a phone with no digits instead of saving an empty one', async () => {
    const db = store();
    expect((await book({ studentName: 'سليم', phone: 'هبعته بعدين' })).statusCode).toBe(400);
    expect(db.attendees).toHaveLength(0);
  });

  test.each([
    ['finished', { scheduledAt: inHours(-48) }],
    ['cancelled', { status: 'CANCELLED' }],
  ])('refuses a %s event', async (_name, event) => {
    const db = store({ event });
    const res = await book({ studentName: 'سليم', phone: '01207123467' });
    expect(res.statusCode).toBe(409);
    expect(db.attendees).toHaveLength(0);
  });

  test('a family booked from another customer\'s open chat gets its own customer', async () => {
    const db = store({
      customers: [{ id: 'chat-owner', phone: '+201146771345', phoneNormalized: '+201146771345' }],
      conversations: [{ id: 'conv-1', customerId: 'chat-owner', channel: 'FACEBOOK' }],
    });
    await book({ studentName: 'زين', guardianName: 'ولي أمر زين', phone: '01067644495', conversationId: 'conv-1' });
    expect(db.attendees[0].customerId).not.toBe('chat-owner');
    expect(db.customers.find((c) => c.id === 'chat-owner').phone).toBe('+201146771345');
  });

  test('a chat customer without a phone still receives the number they just sent', async () => {
    const db = store({
      customers: [{ id: 'chat-owner', phone: '' }],
      conversations: [{ id: 'conv-1', customerId: 'chat-owner', channel: 'FACEBOOK' }],
    });
    await book({ studentName: 'زين', phone: '01067644495', conversationId: 'conv-1' });
    expect(db.attendees[0].customerId).toBe('chat-owner');
    expect(db.customers[0].phone).toBe('01067644495');
  });

  test('a sibling keeps the source of the chat it was booked from, not of a newer one', async () => {
    const db = store({
      customers: [{ id: 'chat-owner', phone: '01067644495', leadSource: 'FACEBOOK' }],
      conversations: [
        { id: 'conv-1', customerId: 'chat-owner', channel: 'FACEBOOK', metadata: '{}' },
        { id: 'conv-2', customerId: 'chat-owner', channel: 'WHATSAPP', metadata: '{}' },
      ],
    });
    await book({ studentName: 'زين', phone: '01067644495', conversationId: 'conv-1' });
    expect(db.attendees[0].sourceChannel).toBe('FACEBOOK');
  });
});

describe('markAttendance', () => {
  const mark = async (marks) => {
    const res = response();
    await markAttendance({ user, params: { id: 'demo-1' }, body: { marks } }, res);
    return res;
  };
  const list = () => [
    { id: 'a', attendanceStatus: 'CONFIRMED' },
    { id: 'b', attendanceStatus: 'REGISTERED' },
    { id: 'c', attendanceStatus: 'CANCELLED' },
  ];

  test('stays open while somebody is unmarked, closes with the last mark', async () => {
    const db = store({ event: { scheduledAt: inHours(-5) }, attendees: list() });
    expect((await mark([{ attendeeId: 'a', status: 'ATTENDED' }])).body.data).toEqual({ updated: 1, remaining: 1, completed: false });
    expect(db.event.status).toBe('SCHEDULED');
    expect((await mark([{ attendeeId: 'b', status: 'ABSENT' }])).body.data).toEqual({ updated: 1, remaining: 0, completed: true });
    expect(db.event.status).toBe('COMPLETED');
    expect(db.attendees[2].attendanceStatus).toBe('CANCELLED');
  });

  test('refuses an event that has not started and an unknown mark', async () => {
    store({ attendees: list() });
    expect((await mark([{ attendeeId: 'a', status: 'ATTENDED' }])).statusCode).toBe(409);
    expect((await mark([{ attendeeId: 'a', status: 'NO_SHOW' }])).statusCode).toBe(400);
  });
});
