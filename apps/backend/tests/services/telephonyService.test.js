const mockPrisma = {
  callAttemptLog: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn()
  },
  order: {
    findFirst: jest.fn(),
    update: jest.fn()
  },
  employeeDevice: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    upsert: jest.fn(),
    update: jest.fn()
  },
  guestOrder: {
    findFirst: jest.fn(),
    update: jest.fn()
  },
  guestCart: {
    findFirst: jest.fn()
  },
  cartContactLog: {
    create: jest.fn()
  },
  company: {
    findUnique: jest.fn(async ({ where }) => ({
      id: where.id,
      settings: JSON.stringify({
        demoDayLeadDistribution: {
          callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: false },
          sla: { enabled: false }
        }
      })
    }))
  },
  customer: {
    updateMany: jest.fn().mockResolvedValue({ count: 0 })
  },
  activityLog: {
    create: jest.fn().mockResolvedValue({ id: 'audit_1' })
  },
  $queryRawUnsafe: jest.fn(),
  $executeRawUnsafe: jest.fn()
};

const demoState = {
  requests: [],
  attendees: [],
  callLogs: []
};

mockPrisma.$queryRawUnsafe.mockImplementation(async (sql, ...params) => {
  if (sql.includes('FROM "education_demo_requests"') && sql.includes('FOR UPDATE')) {
    return demoState.requests.filter((r) => r.id === params[0] && r.companyId === params[1]);
  }
  if (sql.includes('FROM "education_demo_requests"') && sql.includes('assignedAttendeeId')) {
    return demoState.requests.filter((r) => r.companyId === params[0] && r.id === params[1]);
  }
  if (sql.includes('FROM "education_demo_attendees" a')) {
    return demoState.attendees.filter((r) => r.companyId === params[0] && r.id === params[1]);
  }
  if (sql.includes('FROM "education_demo_call_logs"') && sql.includes('telephonySessionId')) {
    const [cid, kind, recordId, sessionId] = params;
    return demoState.callLogs.filter(
      (l) => l.companyId === cid && l.kind === kind && l.recordId === recordId && l.telephonySessionId === sessionId
    );
  }
  return [];
});

mockPrisma.$executeRawUnsafe.mockImplementation(async (sql, ...params) => {
  if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX') || sql.includes('ALTER TABLE')) return 1;
  if (sql.includes('INSERT INTO "education_demo_call_logs"')) {
    const [id, companyId, kind, recordId, userId, userName, channel, result, durationSeconds, notes, nextCallbackAt, telephonySessionId] = params;
    demoState.callLogs.push({
      id, companyId, kind, recordId, userId, userName, channel, result,
      durationSeconds, notes, nextCallbackAt, telephonySessionId, createdAt: new Date()
    });
    return 1;
  }
  if (sql.includes('UPDATE "education_demo_call_logs"')) {
    const [result, notes, nextCallbackAt, id, companyId] = params;
    const row = demoState.callLogs.find((l) => l.id === id && l.companyId === companyId);
    if (!row) return 0;
    row.result = result;
    row.notes = notes;
    row.nextCallbackAt = nextCallbackAt;
    return 1;
  }
  if (sql.includes('UPDATE "education_demo_requests"')) {
    const row = demoState.requests.find((r) => r.id === params[0] && r.companyId === params[1]);
    if (!row) return 0;
    if (sql.includes('"callAttempts" = COALESCE')) {
      row.callAttempts = Number(row.callAttempts || 0) + 1;
      row.lastCallAttemptAt = new Date();
      row.lastCallResult = params[2];
      row.firstContactAt = row.firstContactAt || new Date();
      row.nextCallbackAt = params[3];
    } else if (sql.includes('"lastCallResult" = $3')) {
      row.lastCallResult = params[2];
      row.nextCallbackAt = params[3];
    }
    return 1;
  }
  if (sql.includes('UPDATE "education_demo_attendees"')) {
    const row = demoState.attendees.find((r) => r.id === params[0] && r.companyId === params[1]);
    if (!row) return 0;
    if (sql.includes('"callAttempts" = COALESCE')) {
      row.callAttempts = Number(row.callAttempts || 0) + 1;
      row.lastCallAttemptAt = new Date();
      row.lastCallResult = params[2];
      row.firstContactAt = row.firstContactAt || new Date();
      row.nextCallbackAt = params[3];
    } else if (sql.includes('"lastCallResult" = $3')) {
      row.lastCallResult = params[2];
      row.nextCallbackAt = params[3];
    }
    return 1;
  }
  return 1;
});

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma)
}));

jest.mock('../../services/socketService', () => ({
  io: {
    to: jest.fn().mockReturnThis(),
    emit: jest.fn()
  },
  sockets: { sockets: new Map() },
  isSocketConnected: jest.fn()
}));

const telephonyService = require('../../services/telephonyService');
const socketService = require('../../services/socketService');

describe('TelephonyService - Production Grade Unit Tests', () => {
  const companyId = 'test_comp_telephony_1';
  const userId = 'test_user_telephony_1';
  const deviceId = 'test_device_uuid_123';

  beforeEach(() => {
    jest.clearAllMocks();
    // الافتراضي: سوكت حي — اختبارات الزومبي تقلبه صراحة إلى false
    socketService.isSocketConnected.mockReturnValue(true);
  });

  describe('Presence Honesty (zombie device guard)', () => {
    const zombieDevice = {
      id: 'dev_zombie',
      deviceId,
      deviceName: 'Dead Phone',
      socketId: 'sock_dead_1',
      isOnline: true,
      lastSeenAt: new Date(), // ظهور طازج: التطبيق أُغلق للتو والعلم لم يُظبط
      appVersion: '1.0'
    };

    test('reports offline and self-heals the stale flag when the device socket is dead', async () => {
      mockPrisma.employeeDevice.findFirst.mockResolvedValue(zombieDevice);
      mockPrisma.employeeDevice.update.mockResolvedValue({});
      socketService.isSocketConnected.mockReturnValue(false);

      const presence = await telephonyService.getDevicePresence(companyId, userId);

      expect(presence.isOnline).toBe(false);
      expect(presence.device).toBeNull();
      expect(mockPrisma.employeeDevice.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'dev_zombie' }, data: { isOnline: false } })
      );
    });

    test('reports online when the device socket is verified alive', async () => {
      mockPrisma.employeeDevice.findFirst.mockResolvedValue(zombieDevice);
      socketService.isSocketConnected.mockReturnValue(true);

      const presence = await telephonyService.getDevicePresence(companyId, userId);

      expect(presence.isOnline).toBe(true);
      expect(presence.device?.deviceId).toBe(deviceId);
      expect(mockPrisma.employeeDevice.update).not.toHaveBeenCalled();
    });

    test('initiateCall refuses to open a session for a zombie device (no dead-air call)', async () => {
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'ord_1',
        orderNumber: '1001',
        customerName: 'أحمد',
        customerPhone: '01012345678',
        companyId
      });
      mockPrisma.employeeDevice.findFirst.mockResolvedValue(zombieDevice);
      mockPrisma.employeeDevice.update.mockResolvedValue({});
      socketService.isSocketConnected.mockReturnValue(false);

      await expect(
        telephonyService.initiateCall({ companyId, userId, orderId: 'ord_1' })
      ).rejects.toThrow('لا يوجد هاتف أندرويد متصل حالياً');
      // لا جلسة تُفتح أصلًا — فلا عدّاد محاولات يُستهلك ولا زر يعلق
      expect(mockPrisma.callAttemptLog.create).not.toHaveBeenCalled();
    });
  });

  describe('Outbound Phone Normalization (E.164 & Egyptian Formats)', () => {
    test('normalizes standard 11-digit Egyptian mobile starting with 01', async () => {
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'ord_1',
        orderNumber: '1001',
        customerName: 'أحمد محمود',
        customerPhone: '01012345678',
        companyId
      });
      mockPrisma.employeeDevice.findFirst.mockResolvedValue({
        id: 'dev_1',
        deviceId,
        deviceName: 'Samsung A15',
        lastSeenAt: new Date(),
        isOnline: true
      });
      mockPrisma.callAttemptLog.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'log_1', ...data })
      );

      const result = await telephonyService.initiateCall({
        companyId,
        userId,
        orderId: 'ord_1'
      });

      expect(result.success).toBe(true);
      expect(result.customerPhone).toBe('+201012345678');
      expect(result.sessionId).toMatch(/^call_\d+_/);
    });

    test('rejects non-Egyptian or invalid phone format to prevent toll fraud', async () => {
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'ord_fraud',
        orderNumber: '9999',
        customerName: 'مجهول',
        customerPhone: '01912345678', // Invalid Egyptian carrier (019)
        companyId
      });
      mockPrisma.employeeDevice.findFirst.mockResolvedValue({
        id: 'dev_1',
        deviceId,
        deviceName: 'Samsung A15',
        lastSeenAt: new Date(),
        isOnline: true
      });

      await expect(
        telephonyService.initiateCall({
          companyId,
          userId,
          orderId: 'ord_fraud'
        })
      ).rejects.toThrow('رقم الهاتف ليس رقماً مصرياً صالحاً');
    });
  });

  describe('Tenant Isolation & Rate Limiting Enforcement', () => {
    test('strictly enforces Tenant Isolation - cannot call orders of another company', async () => {
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      // Order belongs to other company, so finding with companyId returns null
      mockPrisma.order.findFirst.mockResolvedValue(null);

      await expect(
        telephonyService.initiateCall({
          companyId,
          userId,
          orderId: 'foreign_order_123'
        })
      ).rejects.toThrow('الطلب غير موجود أو غير تابع لشركتك');
    });

    test('enforces 20-second rate limit between calls for the same user', async () => {
      // Mock an attempt from 5 seconds ago
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue({
        id: 'log_recent',
        companyId,
        userId,
        createdAt: new Date(Date.now() - 5000)
      });

      await expect(
        telephonyService.initiateCall({
          companyId,
          userId,
          orderId: 'ord_1'
        })
      ).rejects.toThrow('يرجى الانتظار 20 ثانية');
    });

    test('blocks outbound call when employee device is offline (Presence Guard)', async () => {
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'ord_1',
        orderNumber: '1001',
        customerName: 'أحمد',
        customerPhone: '01123456789',
        companyId
      });
      mockPrisma.employeeDevice.findFirst.mockResolvedValue(null);

      await expect(
        telephonyService.initiateCall({
          companyId,
          userId,
          orderId: 'ord_1'
        })
      ).rejects.toThrow('لا يوجد هاتف أندرويد متصل حالياً لحسابك');
    });
  });

  describe('Call Completion & TelephonyManager Official Duration', () => {
    test('updates CallAttemptLog with official duration and increments order attempts', async () => {
      const sessionId = 'call_test_123';

      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'log_1',
        sessionId,
        orderId: 'ord_1',
        companyId,
        callerPhone: null
      });
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'log_1', sessionId, ...data })
      );
      mockPrisma.order.update.mockResolvedValue({ id: 'ord_1' });

      const updated = await telephonyService.completeCall({
        companyId,
        userId,
        sessionId,
        durationSeconds: 85,
        callStatus: 'COMPLETED',
        callerPhone: '01099998888',
        result: 'reached'
      });

      expect(updated.durationSeconds).toBe(85);
      expect(updated.callStatus).toBe('COMPLETED');
      expect(updated.result).toBe('reached');
      expect(mockPrisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ord_1' },
          data: expect.objectContaining({
            callAttempts: { increment: 1 }
          })
        })
      );
    });

    test('sets isOnline to false when socketConnected is false in heartbeat', async () => {
      mockPrisma.employeeDevice.findUnique.mockResolvedValue(null);
      mockPrisma.employeeDevice.upsert.mockImplementation(({ update, create }) =>
        Promise.resolve({ id: 'dev_1', ...update })
      );

      const device = await telephonyService.registerOrHeartbeatDevice({
        companyId,
        userId,
        deviceId,
        socketConnected: false
      });

      expect(device.isOnline).toBe(false);
      expect(mockPrisma.employeeDevice.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deviceId },
          update: expect.objectContaining({
            isOnline: false
          })
        })
      );
    });

    test('rejects heartbeat claiming a device registered to another employee in a different company', async () => {
      mockPrisma.employeeDevice.findUnique.mockResolvedValue({
        id: 'dev_hijack',
        deviceId,
        companyId: 'other_company',
        userId: 'other_user'
      });

      await expect(
        telephonyService.registerOrHeartbeatDevice({ companyId, userId, deviceId })
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(mockPrisma.employeeDevice.upsert).not.toHaveBeenCalled();
    });

    test('allows seamless reassignment of a device within the same company', async () => {
      mockPrisma.employeeDevice.findUnique.mockResolvedValue({
        id: 'dev_shared',
        deviceId,
        companyId,
        userId: 'colleague_user'
      });
      mockPrisma.employeeDevice.upsert.mockImplementation(({ update }) =>
        Promise.resolve({ id: 'dev_shared', ...update })
      );

      const device = await telephonyService.registerOrHeartbeatDevice({
        companyId,
        userId,
        deviceId,
        socketConnected: true
      });
      expect(device.isOnline).toBe(true);
      expect(mockPrisma.employeeDevice.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deviceId },
          update: expect.objectContaining({
            userId,
            companyId
          })
        })
      );
    });

    test('allows the same employee to re-heartbeat their own device', async () => {
      mockPrisma.employeeDevice.findUnique.mockResolvedValue({
        id: 'dev_own',
        deviceId,
        companyId,
        userId
      });
      mockPrisma.employeeDevice.upsert.mockImplementation(({ update }) =>
        Promise.resolve({ id: 'dev_own', ...update })
      );

      const device = await telephonyService.registerOrHeartbeatDevice({
        companyId,
        userId,
        deviceId,
        socketConnected: true
      });
      expect(device.isOnline).toBe(true);
      expect(mockPrisma.employeeDevice.upsert).toHaveBeenCalled();
    });

    test('completeCall leaves callerPhone null when callerPhone is not provided', async () => {
      const sessionId = 'call_test_null_caller';

      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'log_2',
        sessionId,
        orderId: 'ord_2',
        companyId,
        callerPhone: null
      });
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'log_2', sessionId, ...data })
      );
      mockPrisma.order.update.mockResolvedValue({ id: 'ord_2' });

      const updated = await telephonyService.completeCall({
        companyId,
        userId,
        sessionId,
        durationSeconds: 30,
        callStatus: 'COMPLETED'
        // callerPhone intentionally omitted
      });

      expect(updated.callerPhone).toBeNull();
      expect(mockPrisma.callAttemptLog.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { sessionId },
          data: expect.objectContaining({
            callerPhone: null
          })
        })
      );
    });

    test('completeCall does not claim the customer answered when the duration is unverified', async () => {
      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({ id: 'log_4', sessionId: 's4', orderId: 'ord_4', companyId });
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) => Promise.resolve({ id: 'log_4', ...data }));
      mockPrisma.order.update.mockResolvedValue({ id: 'ord_4' });
      const complete = (extra) =>
        telephonyService.completeCall({ companyId, userId, sessionId: 's4', durationSeconds: 25, ...extra });

      expect((await complete({ durationVerified: false })).result).toBeNull();
      expect((await complete({ durationVerified: true })).result).toBe('reached');
      expect((await complete({ durationVerified: true, durationSeconds: 0 })).result).toBe('unreached');
    });

    test('rejects completing a session owned by another employee', async () => {
      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'log_3',
        sessionId: 'call_other_agent',
        orderId: 'ord_3',
        companyId,
        userId: 'another_agent',
        callerPhone: null
      });

      await expect(
        telephonyService.completeCall({
          companyId,
          userId,
          sessionId: 'call_other_agent',
          durationSeconds: 10
        })
      ).rejects.toMatchObject({ message: 'غير مصرح بتعديل جلسة مكالمة موظف آخر', statusCode: 403 });
      expect(mockPrisma.callAttemptLog.update).not.toHaveBeenCalled();
    });

    test('rejects completing a session that belongs to another company', async () => {
      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'log_4',
        sessionId: 'call_foreign_company',
        orderId: 'ord_4',
        companyId: 'other_company',
        userId,
        callerPhone: null
      });

      await expect(
        telephonyService.completeCall({
          companyId,
          userId,
          sessionId: 'call_foreign_company',
          durationSeconds: 10
        })
      ).rejects.toMatchObject({ message: 'غير مصرح بتعديل هذه الجلسة', statusCode: 403 });
      expect(mockPrisma.callAttemptLog.update).not.toHaveBeenCalled();
    });

    test('rejects an invalid call result value on completion', async () => {
      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'log_5',
        sessionId: 'call_bogus_result',
        orderId: 'ord_5',
        companyId,
        userId,
        callerPhone: null
      });

      await expect(
        telephonyService.completeCall({
          companyId,
          userId,
          sessionId: 'call_bogus_result',
          durationSeconds: 10,
          result: 'bogus'
        })
      ).rejects.toMatchObject({ message: 'قيمة نتيجة مكالمة غير صالحة', statusCode: 400 });
      expect(mockPrisma.callAttemptLog.update).not.toHaveBeenCalled();
    });

    test('initiates and completes call for guest orders updating guestOrder table', async () => {
      const sessionId = 'call_guest_session_999';
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      mockPrisma.order.findFirst.mockResolvedValue(null); // not regular order
      mockPrisma.guestOrder.findFirst.mockResolvedValue({
        id: 'guest_101',
        orderNumber: 'GUEST-101',
        guestName: 'سارة عميل زائر',
        guestPhone: '01123456789',
        companyId
      });
      mockPrisma.employeeDevice.findFirst.mockResolvedValue({
        id: 'dev_1',
        deviceId,
        deviceName: 'Pixel 8',
        lastSeenAt: new Date(),
        isOnline: true
      });
      mockPrisma.callAttemptLog.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'log_guest_1', ...data })
      );

      const initiated = await telephonyService.initiateCall({
        companyId,
        userId,
        orderId: 'guest_101'
      });

      expect(initiated.success).toBe(true);
      expect(initiated.customerPhone).toBe('+201123456789');
      expect(mockPrisma.callAttemptLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            guestOrderId: 'guest_101',
            callStatus: 'INITIATED'
          })
        })
      );

      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'log_guest_1',
        sessionId,
        guestOrderId: 'guest_101',
        companyId
      });
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'log_guest_1', sessionId, ...data })
      );
      mockPrisma.guestOrder.update.mockResolvedValue({ id: 'guest_101' });

      await telephonyService.completeCall({
        companyId,
        userId,
        sessionId,
        durationSeconds: 45
      });

      expect(mockPrisma.guestOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'guest_101' },
          data: expect.objectContaining({
            callAttempts: { increment: 1 }
          })
        })
      );
    });

    test('initiates and completes call for abandoned guest cart recovery', async () => {
      const sessionId = 'call_cart_session_111';
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      mockPrisma.order.findFirst.mockResolvedValue(null);
      mockPrisma.guestOrder.findFirst.mockResolvedValue(null);
      mockPrisma.guestCart.findFirst.mockResolvedValue({
        id: 'cuid_cart_123',
        cartId: 'CART-ABC123',
        checkoutData: JSON.stringify({
          customerName: 'محمد أحمد',
          customerPhone: '01099887766'
        }),
        companyId
      });
      mockPrisma.employeeDevice.findFirst.mockResolvedValue({
        id: 'dev_1',
        deviceId,
        deviceName: 'Pixel 8',
        lastSeenAt: new Date(),
        isOnline: true
      });
      mockPrisma.callAttemptLog.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'log_cart_1', ...data })
      );

      const initiated = await telephonyService.initiateCall({
        companyId,
        userId,
        orderId: 'CART-ABC123'
      });

      expect(initiated.success).toBe(true);
      expect(initiated.customerPhone).toBe('+201099887766');
      expect(mockPrisma.callAttemptLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            notes: 'CART:CART-ABC123',
            callStatus: 'INITIATED'
          })
        })
      );

      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'log_cart_1',
        sessionId,
        notes: 'CART:CART-ABC123',
        companyId
      });
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'log_cart_1', sessionId, result: 'reached', ...data })
      );

      await telephonyService.completeCall({
        companyId,
        userId,
        sessionId,
        durationSeconds: 60,
        result: 'reached'
      });

      expect(mockPrisma.cartContactLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cartId: 'CART-ABC123',
            method: 'call',
            result: 'reached'
          })
        })
      );
    });
  });

  describe('Active Call Watchdog (getActiveCall)', () => {
    it('returns null when companyId is missing or no initiated call exists', async () => {
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      const res = await telephonyService.getActiveCall({ companyId, userId });
      expect(res).toBeNull();

      const noComp = await telephonyService.getActiveCall({ companyId: null, userId });
      expect(noComp).toBeNull();
    });

    it('returns active call details when a call was initiated recently', async () => {
      const startedAt = new Date();
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue({
        id: 'active_log_1',
        sessionId: 'call_active_123',
        orderId: 'ORD-999',
        customerPhone: '+201012345678',
        callStatus: 'INITIATED',
        startedAt
      });
      mockPrisma.order.findFirst.mockResolvedValue({
        id: 'ORD-999',
        orderNumber: 'ORD-999',
        customerName: 'أحمد محمود'
      });

      const res = await telephonyService.getActiveCall({ companyId, userId });
      expect(mockPrisma.callAttemptLog.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            companyId,
            callStatus: 'INITIATED',
            userId
          })
        })
      );
      expect(res).toEqual({
        sessionId: 'call_active_123',
        orderId: 'ORD-999',
        orderNumber: 'ORD-999',
        customerName: 'أحمد محمود',
        customerPhone: '+201012345678',
        startedAt
      });
    });
  });

  describe('Diagnostic Logging (recordDiagnosticLog & getDiagnosticLogs)', () => {
    it('records and returns diagnostics scoped strictly to companyId', async () => {
      telephonyService.diagnosticLogs = [];

      // Record logs for companyId
      const entry1 = telephonyService.recordDiagnosticLog({
        companyId,
        userId,
        event: 'AGENT_INIT',
        deviceId: 'dev_huawei_1',
        deviceName: 'HUAWEI STK-L21',
        details: { mode: 'capacitor' }
      });

      const entry2 = telephonyService.recordDiagnosticLog({
        companyId,
        userId,
        event: 'NATIVE_DIAL_SUCCESS',
        deviceId: 'dev_huawei_1',
        deviceName: 'HUAWEI STK-L21',
        details: { phone: '01012345678' }
      });

      // Record log for another company
      telephonyService.recordDiagnosticLog({
        companyId: 'other_company_999',
        userId: 'other_user',
        event: 'NATIVE_DIAL_FAILED',
        deviceId: 'dev_other',
        deviceName: 'Other Phone'
      });

      expect(entry1).toBeDefined();
      expect(entry1.event).toBe('AGENT_INIT');
      expect(entry2.event).toBe('NATIVE_DIAL_SUCCESS');

      const logs = await telephonyService.getDiagnosticLogs({ companyId });
      expect(logs.length).toBe(2);
      expect(logs[0].event).toBe('NATIVE_DIAL_SUCCESS'); // latest first
      expect(logs[1].event).toBe('AGENT_INIT');

      // Check tenant isolation
      const otherLogs = await telephonyService.getDiagnosticLogs({ companyId: 'other_company_999' });
      expect(otherLogs.length).toBe(1);
      expect(otherLogs[0].event).toBe('NATIVE_DIAL_FAILED');
    });

    it('returns empty array if companyId is missing', async () => {
      expect(await telephonyService.getDiagnosticLogs({ companyId: null })).toEqual([]);
      expect(telephonyService.recordDiagnosticLog({ companyId: null, event: 'TEST' })).toBeNull();
    });

    it('preserves client-provided timestamp when supplied', () => {
      telephonyService.diagnosticLogs = [];
      const clientTs = '2026-10-19T10:00:00.000Z';
      const entry = telephonyService.recordDiagnosticLog({
        companyId,
        userId,
        event: 'TEST_EVENT',
        timestamp: clientTs
      });
      expect(entry.timestamp).toBe(clientTs);
    });
  });

  describe('Demo Day lead calls (DEMO_REQ / DEMO_ATT)', () => {
    const otherUserId = 'other_agent_demo';
    const demoDevice = {
      id: 'dev_demo_1',
      deviceId,
      deviceName: 'Demo Phone',
      socketId: 'sock_demo_1',
      userId,
      isOnline: true,
      lastSeenAt: new Date()
    };
    const buildDemoRequest = (overrides = {}) => ({
      id: 'r_demo_1',
      companyId,
      studentName: 'طالب ديمو',
      phone: '01012345678',
      assignedToId: userId,
      followUpStatus: 'NEW',
      assignedAttendeeId: null,
      firstContactAt: null,
      callAttempts: 0,
      lastCallResult: null,
      nextCallbackAt: null,
      confirmedAt: null,
      confirmedBy: null,
      notes: null,
      ...overrides
    });
    const buildDemoAttendee = (overrides = {}) => ({
      id: 'att_demo_1',
      companyId,
      demoDayId: 'day_1',
      studentName: 'طالب ديمو',
      phone: '01123456789',
      assignedToId: userId,
      attendanceStatus: 'REGISTERED',
      firstContactAt: null,
      callAttempts: 0,
      lastCallResult: null,
      nextCallbackAt: null,
      confirmedAt: null,
      confirmedBy: null,
      notes: null,
      ...overrides
    });

    beforeEach(() => {
      demoState.requests = [];
      demoState.attendees = [];
      demoState.callLogs = [];
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      mockPrisma.callAttemptLog.create.mockImplementation(({ data }) => Promise.resolve({ id: 'call_log_1', ...data }));
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) => Promise.resolve({ id: 'call_log_1', ...data }));
      mockPrisma.employeeDevice.findFirst.mockResolvedValue(demoDevice);
      mockPrisma.employeeDevice.update.mockResolvedValue({});
      mockPrisma.order.findFirst.mockResolvedValue(null);
      mockPrisma.company.findUnique.mockImplementation(async ({ where }) => ({
        id: where.id,
        settings: JSON.stringify({
          demoDayLeadDistribution: {
            callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: false },
            sla: { enabled: false }
          }
        })
      }));
      socketService.isSocketConnected.mockReturnValue(true);
    });

    test('DEMO_REQ own lead calls lead phone, ignores targetPhone, and dials only caller rooms/device', async () => {
      demoState.requests.push(buildDemoRequest());
      const result = await telephonyService.initiateCall({
        companyId,
        userId,
        orderId: 'DEMO_REQ:r_demo_1',
        targetPhone: '01099998888'
      });
      expect(result.success).toBe(true);
      expect(result.orderId).toBe('DEMO_REQ:r_demo_1');
      expect(result.customerPhone).toBe('+201012345678');
      expect(mockPrisma.order.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.callAttemptLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            notes: 'DEMO_REQ:r_demo_1',
            customerPhone: '+201012345678',
            callStatus: 'INITIATED'
          })
        })
      );
      const rooms = socketService.io.to.mock.calls.map((c) => c[0]);
      expect(rooms).toContain(`user_${userId}`);
      expect(rooms).toContain(`user:${userId}`);
      expect(rooms).toContain('sock_demo_1');
      expect(rooms.some((r) => String(r).startsWith('company_'))).toBe(false);
      expect(socketService.io.emit).toHaveBeenCalledWith(
        'telephony:dial',
        expect.objectContaining({ orderId: 'DEMO_REQ:r_demo_1', customerPhone: '+201012345678' })
      );
    });

    test('DEMO_ATT booking uses attendance marker and lead phone', async () => {
      demoState.attendees.push(buildDemoAttendee());
      const result = await telephonyService.initiateCall({
        companyId,
        userId,
        orderId: 'DEMO_ATT:att_demo_1',
        targetPhone: '01099998888'
      });
      expect(result.success).toBe(true);
      expect(result.orderId).toBe('DEMO_ATT:att_demo_1');
      expect(result.customerPhone).toBe('+201123456789');
      expect(mockPrisma.callAttemptLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ notes: 'DEMO_ATT:att_demo_1' })
        })
      );
    });

    test('colleague lead is 404 for employee, allowed for supervisor, other company is 404', async () => {
      demoState.requests.push(buildDemoRequest({ assignedToId: otherUserId }));
      await expect(
        telephonyService.initiateCall({ companyId, userId, orderId: 'DEMO_REQ:r_demo_1' })
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(mockPrisma.callAttemptLog.create).not.toHaveBeenCalled();

      const supervisorResult = await telephonyService.initiateCall({
        companyId,
        userId,
        orderId: 'DEMO_REQ:r_demo_1',
        isSupervisor: true
      });
      expect(supervisorResult.success).toBe(true);
      expect(supervisorResult.orderId).toBe('DEMO_REQ:r_demo_1');

      demoState.requests = [buildDemoRequest({ companyId: 'other_company' })];
      await expect(
        telephonyService.initiateCall({ companyId, userId, orderId: 'DEMO_REQ:r_demo_1', isSupervisor: true })
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test('completeCall records via logLeadCall, keeps marker, and is idempotent per session', async () => {
      demoState.requests.push(buildDemoRequest());
      const callLog = {
        id: 'call_log_demo',
        sessionId: 'sess_demo_1',
        companyId,
        userId,
        notes: 'DEMO_REQ:r_demo_1',
        orderId: null,
        guestOrderId: null,
        callerPhone: null
      };
      mockPrisma.callAttemptLog.findUnique.mockResolvedValue(callLog);
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) => Promise.resolve({
        ...callLog, ...data
      }));

      const first = await telephonyService.completeCall({
        companyId,
        userId,
        sessionId: 'sess_demo_1',
        durationSeconds: 85,
        callStatus: 'COMPLETED',
        result: 'reached',
        notes: 'employee note'
      });
      expect(first.notes).toBe('DEMO_REQ:r_demo_1');
      expect(mockPrisma.callAttemptLog.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ notes: 'DEMO_REQ:r_demo_1' }) })
      );
      expect(demoState.callLogs).toHaveLength(1);
      expect(demoState.callLogs[0]).toEqual(expect.objectContaining({
        companyId,
        kind: 'DEMO_REQUEST',
        recordId: 'r_demo_1',
        channel: 'TELEPHONY',
        result: 'reached',
        durationSeconds: 85,
        telephonySessionId: 'sess_demo_1'
      }));
      expect(demoState.requests[0].callAttempts).toBe(1);
      expect(socketService.io.emit).toHaveBeenCalledWith(
        'telephony:call_ended',
        expect.objectContaining({ orderId: 'DEMO_REQ:r_demo_1' })
      );

      await telephonyService.completeCall({
        companyId,
        userId,
        sessionId: 'sess_demo_1',
        durationSeconds: 40,
        callStatus: 'COMPLETED'
      });
      expect(demoState.callLogs).toHaveLength(1);
      // The phone may report twice; the outcome already saved stays.
      expect(demoState.callLogs[0].result).toBe('reached');
      expect(demoState.requests[0].callAttempts).toBe(1);
      const updateCalls = mockPrisma.callAttemptLog.update.mock.calls;
      expect(updateCalls.every(([arg]) => arg.data.notes === 'DEMO_REQ:r_demo_1')).toBe(true);
    });

    test('completeCall still succeeds when demo log sync fails', async () => {
      demoState.requests.push(buildDemoRequest());
      mockPrisma.callAttemptLog.findUnique.mockResolvedValue({
        id: 'call_log_fail', sessionId: 'sess_fail', companyId, userId,
        notes: 'DEMO_REQ:r_demo_1', orderId: null, guestOrderId: null, callerPhone: null
      });
      mockPrisma.callAttemptLog.update.mockImplementation(({ data }) => Promise.resolve({ id: 'call_log_fail', ...data }));
      mockPrisma.company.findUnique.mockRejectedValueOnce(new Error('db fail'));
      const updated = await telephonyService.completeCall({
        companyId, userId, sessionId: 'sess_fail', durationSeconds: 10, result: 'reached'
      });
      expect(updated).toBeDefined();
      expect(mockPrisma.callAttemptLog.update).toHaveBeenCalled();
      expect(socketService.io.emit).toHaveBeenCalledWith(
        'telephony:call_ended',
        expect.objectContaining({ orderId: 'DEMO_REQ:r_demo_1' })
      );
    });

    test('rings only the caller\'s own phone, never a colleague\'s', async () => {
      demoState.requests.push(buildDemoRequest());
      mockPrisma.employeeDevice.findFirst.mockImplementation(async ({ where }) => (where.userId === userId ? null : demoDevice));
      await expect(
        telephonyService.initiateCall({ companyId, userId, orderId: 'DEMO_REQ:r_demo_1' })
      ).rejects.toThrow('لا يوجد هاتف أندرويد متصل');
      expect(mockPrisma.callAttemptLog.create).not.toHaveBeenCalled();
    });

    test('a colleague\'s phone asking for the active call is not given a Demo Day call', async () => {
      mockPrisma.callAttemptLog.findFirst.mockResolvedValue(null);
      await telephonyService.getActiveCall({ companyId, userId: otherUserId });
      const companyWide = mockPrisma.callAttemptLog.findFirst.mock.calls.map(([arg]) => arg.where).find((where) => !where.userId);
      expect(companyWide.OR).toEqual([{ notes: null }, { NOT: { notes: { startsWith: 'DEMO_' } } }]);
    });
  });
});
