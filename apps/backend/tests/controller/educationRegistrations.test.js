const test = require('node:test');
const assert = require('node:assert');
const sharedDb = require('../../services/sharedDatabase');
const notificationService = require('../../services/notificationService');

const originalGetSharedPrisma = sharedDb.getSharedPrismaClient;
const originalCreateNotification = notificationService.createNotification;

let activePrismaGetter = originalGetSharedPrisma;
sharedDb.getSharedPrismaClient = () => activePrismaGetter();

const controller = require('../../controller/educationRegistrationsController');

function mockRes() {
  const state = { statusCode: 200, body: null };
  return {
    status(code) {
      state.statusCode = code;
      return this;
    },
    json(payload) {
      state.body = payload;
      return this;
    },
    get state() {
      return state;
    },
  };
}

test('educationRegistrationsController — waitlist requests, unified board, status sync & quick assignment', async (t) => {
  const requestsDb = [];
  const demoDaysDb = [
    {
      id: 'demo_future_1',
      companyId: 'cmp_1',
      title: 'ديمو داي — ورشة بناء أول لعبة',
      scheduledAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
      durationMinutes: 60,
      locationType: 'OFFLINE',
      branchId: 'br_1',
      branchName: 'فرع المعادي',
      capacity: 15,
      status: 'SCHEDULED',
    },
  ];
  const attendeesDb = [
    {
      id: 'att_existing_1',
      companyId: 'cmp_1',
      demoDayId: 'demo_future_1',
      studentName: 'سلمى طارق',
      guardianName: 'طارق',
      phone: '01011112222',
      age: 9,
      grade: 'Grade 4',
      attendanceStatus: 'CONFIRMED',
      conversionStatus: 'PENDING',
      branchId: 'br_1',
      notes: 'مهتمة بالبرمجة',
      sourceChannel: 'WHATSAPP',
      registeredByName: 'نور',
      conversationId: 'conv_1',
      createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
    },
  ];
  const enrollmentsDb = [
    {
      id: 'enr_wc_1',
      companyId: 'cmp_1',
      studentId: 'stu_1',
      packageId: 'pkg_wc_9_11',
      amountPaid: 1500,
      finalAmount: 1500,
      paymentStatus: 'COMPLETED',
      branchId: 'br_1',
      isActive: true,
      notes: 'Winter Camp حضوري',
      followUpStatus: 'NEW',
      enrollmentDate: new Date(Date.now() - 1800 * 1000).toISOString(),
      studentName: 'يوسف كريم',
      age: 10,
      grade: 'Grade 5',
      phone: '01033334444',
      guardianName: 'كريم محمد',
      packageName: 'Winter Camp — فئة 9-11 سنة',
      packagePrice: 1500,
      hoursCount: 18,
      subjectName: 'Winter Camp — إجازة نصف السنة',
      branchName: 'فرع المعادي',
    },
  ];
  const branchesDb = [{ id: 'br_1', companyId: 'cmp_1', name: 'فرع المعادي', classrooms: [] }];
  const customersDb = [];
  const notificationsSent = [];

  notificationService.createNotification = async (payload) => {
    notificationsSent.push(payload);
    return { id: `notif_${notificationsSent.length}`, ...payload };
  };

  const mockPrisma = {
    customer: {
      findFirst: async ({ where }) =>
        customersDb.find((c) => c.companyId === where.companyId && c.phone === where.phone) || null,
      findMany: async ({ where }) => {
        const companyId = where?.companyId;
        const phoneList = where?.OR?.flatMap((cond) => cond.phone?.in || cond.phoneNormalized?.in || []) || [];
        return customersDb.filter(
          (c) => c.companyId === companyId && (!phoneList.length || phoneList.includes(c.phone))
        );
      },
      create: async ({ data }) => {
        const row = { id: `cust_${customersDb.length + 1}`, ...data };
        customersDb.push(row);
        return row;
      },
    },
    conversation: {
      findFirst: async () => null,
    },
    activityLog: {
      create: async () => ({ id: 'log_1' }),
    },
    $executeRawUnsafe: async (sql, ...params) => {
      if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX') || sql.includes('ALTER TABLE')) {
        return 1;
      }
      if (sql.includes('INSERT INTO "education_demo_requests"')) {
        const [
          id, companyId, customerId, studentName, guardianName, phone,
          age, grade, locationPreference, branchId, preferredBranch,
          notes, sourceChannel, registeredByType, registeredByName, conversationId,
        ] = params;
        requestsDb.push({
          id,
          companyId,
          customerId,
          studentName,
          guardianName,
          phone,
          age,
          grade,
          locationPreference,
          branchId,
          preferredBranch,
          followUpStatus: 'NEW',
          assignedDemoDayId: null,
          assignedAttendeeId: null,
          notes,
          sourceChannel,
          registeredByType,
          registeredByName,
          conversationId,
          createdAt: new Date().toISOString(),
        });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_requests"') && sql.includes('"assignedDemoDayId"')) {
        const [demoDayId, attendeeId, id, companyId] = params;
        const row = requestsDb.find((r) => r.id === id && r.companyId === companyId);
        if (!row) return 0;
        row.assignedDemoDayId = demoDayId;
        row.assignedAttendeeId = attendeeId;
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_requests"') && sql.includes('"followUpStatus"')) {
        const [status, notesProvided, notes, id, companyId] = params;
        const row = requestsDb.find((r) => r.id === id && r.companyId === companyId);
        if (!row) return 0;
        row.followUpStatus = status;
        if (notesProvided) row.notes = notes;
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_attendees"') && sql.includes('"attendanceStatus"')) {
        const [attStatus, notesProvided, notes, id, companyId] = params;
        const row = attendeesDb.find((a) => a.id === id && a.companyId === companyId);
        if (!row) return 0;
        row.attendanceStatus = attStatus;
        if (notesProvided) row.notes = notes;
        return 1;
      }
      if (sql.includes('UPDATE "education_enrollments"') && sql.includes('"followUpStatus"')) {
        const [status, notesProvided, notes, id, companyId] = params;
        const row = enrollmentsDb.find((e) => e.id === id && e.companyId === companyId);
        if (!row) return 0;
        row.followUpStatus = status;
        if (notesProvided) row.notes = notes;
        return 1;
      }
      if (sql.includes('INSERT INTO "education_demo_attendees"')) {
        const [
          id, companyId, demoDayId, customerId, studentName, guardianName,
          phone, age, grade, attendanceStatus, branchId, notes, conversationId,
          registeredByType, registeredByName, sourceChannel,
        ] = params;
        attendeesDb.push({
          id,
          companyId,
          demoDayId,
          customerId,
          studentName,
          guardianName,
          phone,
          age,
          grade,
          attendanceStatus,
          conversionStatus: 'PENDING',
          branchId,
          notes,
          conversationId,
          registeredByType,
          registeredByName,
          sourceChannel,
          createdAt: new Date().toISOString(),
        });
        return 1;
      }
      if (sql.includes('DELETE FROM "education_demo_requests"')) {
        const [id, companyId] = params;
        const idx = requestsDb.findIndex((r) => r.id === id && r.companyId === companyId);
        if (idx === -1) return 0;
        requestsDb.splice(idx, 1);
        return 1;
      }
      return 0;
    },
    $queryRawUnsafe: async (sql, ...params) => {
      if (sql.includes('FROM "branches"')) {
        return branchesDb.filter((b) => b.companyId === params[0]);
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('ANY($2::text[])') && sql.includes('regexp_replace')) {
        const [companyId, variants] = params;
        return requestsDb.filter(
          (r) =>
            r.companyId === companyId &&
            !r.assignedAttendeeId &&
            r.followUpStatus !== 'CANCELLED' &&
            variants.includes(String(r.phone).replace(/\D/g, ''))
        );
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('"id" = ANY($2::text[])')) {
        const [companyId, ids] = params;
        return requestsDb.filter((r) => r.companyId === companyId && ids.includes(r.id) && !r.assignedAttendeeId);
      }
      if (sql.includes('FROM "education_demo_requests" r')) {
        const [companyId] = params;
        return requestsDb
          .filter((r) => r.companyId === companyId && !r.assignedAttendeeId)
          .map((r) => ({
            ...r,
            branchName: branchesDb.find((b) => b.id === r.branchId)?.name || r.preferredBranch || null,
          }));
      }
      if (sql.includes('FROM "education_demo_attendees" a')) {
        const [companyId] = params;
        return attendeesDb
          .filter((a) => a.companyId === companyId)
          .map((a) => {
            const ev = demoDaysDb.find((d) => d.id === a.demoDayId);
            return {
              ...a,
              demoDayTitle: ev?.title || '',
              scheduledAt: ev?.scheduledAt || null,
              locationType: ev?.locationType || 'ONLINE',
              branchName: branchesDb.find((b) => b.id === a.branchId)?.name || ev?.branchName || null,
            };
          });
      }
      if (sql.includes('FROM "education_enrollments" e')) {
        const [companyId] = params;
        return enrollmentsDb.filter((e) => e.companyId === companyId);
      }
      if (sql.includes('"upcomingDemoDaysCount"')) {
        const [companyId] = params;
        return [
          {
            upcomingDemoDaysCount: demoDaysDb.filter((d) => d.companyId === companyId).length,
            assignedRequestsCount: requestsDb.filter((r) => r.companyId === companyId && r.assignedAttendeeId).length,
          },
        ];
      }
      if (sql.includes('FROM "education_demo_days" d')) {
        const [demoDayId, companyId] = params;
        return demoDaysDb.filter((d) => d.id === demoDayId && d.companyId === companyId);
      }
      if (sql.includes('COUNT(*)::int AS total FROM "education_demo_attendees"')) {
        const [demoDayId, companyId] = params;
        return [
          {
            total: attendeesDb.filter(
              (a) => a.demoDayId === demoDayId && a.companyId === companyId && a.attendanceStatus !== 'CANCELLED'
            ).length,
          },
        ];
      }
      if (sql.includes('SELECT id, "studentName", phone FROM "education_demo_attendees"')) {
        const [demoDayId, companyId] = params;
        return attendeesDb.filter(
          (a) => a.demoDayId === demoDayId && a.companyId === companyId && a.attendanceStatus !== 'CANCELLED'
        );
      }
      return [];
    },
  };

  activePrismaGetter = () => mockPrisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
    notificationService.createNotification = originalCreateNotification;
  });

  const adminUser = { id: 'usr_1', companyId: 'cmp_1', role: 'COMPANY_ADMIN', name: 'أدمن', userPermissions: ['education.demoday.manage'] };

  await t.test('creates a waitlist request, notifies staff, and deduplicates repeat requests', async () => {
    const req1 = {
      user: adminUser,
      body: {
        studentName: 'عمر خالد',
        guardianName: 'خالد',
        phone: '01099887766',
        age: 11,
        locationPreference: 'OFFLINE',
        preferredBranch: 'المعادي',
        notes: 'يفضل يوم الجمعة',
      },
    };
    const res1 = mockRes();
    await controller.createDemoDayRequest(req1, res1);

    assert.strictEqual(res1.state.statusCode, 201);
    assert.strictEqual(res1.state.body.success, true);
    assert.strictEqual(res1.state.body.alreadyRequested, false);
    assert.strictEqual(res1.state.body.data.branchId, 'br_1');
    assert.strictEqual(res1.state.body.data.branchName, 'فرع المعادي');
    assert.strictEqual(res1.state.body.data.staffNotified, true);
    assert.strictEqual(notificationsSent.length, 1);
    assert.strictEqual(notificationsSent[0].type, 'EDUCATION_DEMO_REQUEST');

    // Duplicate repeat request for same child + phone does not insert a second row
    const res2 = mockRes();
    await controller.createDemoDayRequest(req1, res2);
    assert.strictEqual(res2.state.body.success, true);
    assert.strictEqual(res2.state.body.alreadyRequested, true);
    assert.strictEqual(requestsDb.length, 1);
  });

  await t.test('unified board aggregates waitlist requests, demo bookings, and Winter Camp enrollments with counts', async () => {
    const res = mockRes();
    await controller.getUnifiedRegistrations({ user: adminUser, query: {} }, res);

    assert.strictEqual(res.state.statusCode, 200);
    const { items, counts, programs } = res.state.body.data;
    assert.strictEqual(items.length, 3);
    assert.strictEqual(counts.total, 3);
    assert.strictEqual(counts.demoRequests, 1);
    assert.strictEqual(counts.demoBookings, 1);
    assert.strictEqual(counts.enrollments, 1);
    assert.strictEqual(counts.byStatus.NEW, 2);
    assert.strictEqual(counts.byStatus.PHONE_CONFIRMED, 1);
    assert.ok(programs.some((p) => p.name.includes('Winter Camp')));

    // Filter by Winter Camp returns only the Winter Camp enrollment
    const resCamp = mockRes();
    await controller.getUnifiedRegistrations(
      { user: adminUser, query: { program: 'Winter Camp' } },
      resCamp
    );
    assert.strictEqual(resCamp.state.body.data.items.length, 1);
    assert.strictEqual(resCamp.state.body.data.items[0].kind, 'ENROLLMENT');
  });

  await t.test('updates follow-up status across DEMO_REQUEST, DEMO_BOOKING, and ENROLLMENT', async () => {
    const reqId = requestsDb[0].id;

    const r1 = mockRes();
    await controller.updateRegistrationFollowUpStatus(
      { user: adminUser, params: { kind: 'DEMO_REQUEST', id: reqId }, body: { followUpStatus: 'PHONE_CONFIRMED' } },
      r1
    );
    assert.strictEqual(r1.state.body.success, true);
    assert.strictEqual(requestsDb[0].followUpStatus, 'PHONE_CONFIRMED');

    const r2 = mockRes();
    await controller.updateRegistrationFollowUpStatus(
      { user: adminUser, params: { kind: 'DEMO_BOOKING', id: 'att_existing_1' }, body: { followUpStatus: 'ATTENDED' } },
      r2
    );
    assert.strictEqual(r2.state.body.success, true);
    assert.strictEqual(attendeesDb[0].attendanceStatus, 'ATTENDED');

    const r3 = mockRes();
    await controller.updateRegistrationFollowUpStatus(
      { user: adminUser, params: { kind: 'ENROLLMENT', id: 'enr_wc_1' }, body: { followUpStatus: 'NO_SHOW' } },
      r3
    );
    assert.strictEqual(r3.state.body.success, true);
    assert.strictEqual(enrollmentsDb[0].followUpStatus, 'NO_SHOW');
  });

  await t.test('assigns waiting demo requests into a scheduled Demo Day without double-counting', async () => {
    const reqId = requestsDb[0].id;
    const res = mockRes();
    await controller.assignDemoDayRequests(
      { user: adminUser, params: {}, body: { demoDayId: 'demo_future_1', requestIds: [reqId] } },
      res
    );

    assert.strictEqual(res.state.statusCode, 200);
    assert.strictEqual(res.state.body.success, true);
    assert.strictEqual(res.state.body.data.assignedCount, 1);
    assert.strictEqual(attendeesDb.length, 2);
    assert.strictEqual(requestsDb[0].assignedDemoDayId, 'demo_future_1');
    assert.ok(requestsDb[0].assignedAttendeeId);

    // Unified board now reflects 0 open waitlist requests and 2 demo bookings (no double count)
    const boardRes = mockRes();
    await controller.getUnifiedRegistrations({ user: adminUser, query: {} }, boardRes);
    assert.strictEqual(boardRes.state.body.data.counts.demoRequests, 0);
    assert.strictEqual(boardRes.state.body.data.counts.demoBookings, 2);
    assert.strictEqual(boardRes.state.body.data.counts.assignedRequestsCount, 1);
  });
});

test('public assessment request — joins the waiting list and tells the visitor nothing about stored families', async (t) => {
  const inserted = [];
  const stored = {
    id: 'req_old', companyId: 'cmp_1', studentName: 'عمر خالد', guardianName: 'خالد السيد',
    phone: '01099887766', followUpStatus: 'NEW',
  };
  let installed = true;
  let existing = [];
  const prisma = {
    companyApp: { findFirst: async ({ where }) => (installed && where.companyId === 'cmp_1' ? { id: 'app_1', status: 'ACTIVE' } : null) },
    customer: {
      findFirst: async () => null,
      findMany: async () => [],
      create: async ({ data }) => ({ id: 'cust_new', ...data }),
    },
    activityLog: { create: async () => ({}) },
    $executeRawUnsafe: async (sql, ...args) => {
      if (sql.includes('INSERT INTO "education_demo_requests"')) inserted.push(args);
      return 1;
    },
    $queryRawUnsafe: async (sql) => {
      if (sql.includes('FROM "branches"')) return [{ id: 'br_1', name: 'فرع فؤاد (وسط البلد)' }];
      if (sql.includes('FROM "education_demo_requests"')) return existing;
      return [];
    },
  };
  const previousGetter = activePrismaGetter;
  const previousNotify = notificationService.createNotification;
  const notified = [];
  activePrismaGetter = () => prisma;
  notificationService.createNotification = async (payload) => { notified.push(payload); return { id: 'n1' }; };

  const send = async (body, companyId = 'cmp_1') => {
    const res = mockRes();
    await controller.createPublicDemoDayRequest({ query: { companyId }, headers: {}, ip: '1.1.1.1', body }, res);
    return res.state;
  };
  const form = {
    studentName: 'عمر خالد', guardianName: 'خالد', phone: '٠١٠٩٩٨٨٧٧٦٦', age: 10,
    preferredBranch: 'فرع فؤاد (وسط البلد)', locationPreference: 'OFFLINE',
    utm_source: 'facebook', utm_campaign: 'winter', registeredByType: 'EMPLOYEE', conversationId: 'conv_9',
  };

  await t.test('a new request is stored as self registered and the team is told', async () => {
    const state = await send(form);
    assert.strictEqual(state.statusCode, 201);
    assert.deepStrictEqual(state.body, { success: true });
    assert.strictEqual(inserted.length, 1);
    const row = inserted[0];
    assert.ok(row.includes('01099887766'), 'Arabic digits are kept as a phone');
    assert.ok(row.includes('br_1'));
    assert.ok(row.includes('SELF'));
    assert.ok(!row.includes('EMPLOYEE') && !row.includes('conv_9'), 'the visitor cannot set staff fields');
    assert.ok(row.some((v) => String(v).includes('الحملة: winter')));
    assert.strictEqual(notified.length, 1);
    assert.strictEqual(notified[0].companyId, 'cmp_1');
  });

  await t.test('a repeated request answers the same and echoes nothing', async () => {
    existing = [stored];
    const state = await send(form);
    assert.strictEqual(state.statusCode, 201);
    assert.deepStrictEqual(state.body, { success: true });
    assert.strictEqual(inserted.length, 1);
    existing = [];
  });

  await t.test('a bad phone, an unknown company and a company without the app are refused', async () => {
    assert.strictEqual((await send({ ...form, phone: '12' })).statusCode, 400);
    assert.strictEqual((await send(form, 'cmp_other')).statusCode, 404);
    assert.strictEqual((await send(form, '')).statusCode, 404);
    installed = false;
    assert.strictEqual((await send(form)).statusCode, 404);
    assert.strictEqual(inserted.length, 1);
  });

  activePrismaGetter = previousGetter;
  notificationService.createNotification = previousNotify;
});
