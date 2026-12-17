const mockPrisma = {
  $executeRawUnsafe: jest.fn().mockResolvedValue(1),
  attendance: {
    findFirst: jest.fn(),
  },
  overtimeSession: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    count: jest.fn(),
  },
  shiftHandover: {
    findFirst: jest.fn(),
  },
  company: {
    findUnique: jest.fn(),
  },
  shiftAssignment: {
    findFirst: jest.fn(),
  },
  user: {
    findMany: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  mockPrisma,
}));

jest.mock('../../services/socketService', () => ({
  getIO: jest.fn(() => ({
    to: jest.fn(() => ({
      emit: jest.fn(),
    })),
  })),
  emitToCompany: jest.fn(),
  emitToUser: jest.fn(),
}));

const shiftService = require('../../services/shiftService');

describe('ShiftService - Overtime Request & Manager Approval', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    shiftService.prisma = mockPrisma;
    shiftService.tablesEnsured = true;

    mockPrisma.attendance.findFirst.mockResolvedValue(null);
    mockPrisma.overtimeSession.findFirst.mockResolvedValue(null);
    mockPrisma.overtimeSession.findMany.mockResolvedValue([]);
    mockPrisma.overtimeSession.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.overtimeSession.count.mockResolvedValue(0);
    mockPrisma.shiftHandover.findFirst.mockResolvedValue(null);
    mockPrisma.company.findUnique.mockResolvedValue({ timezone: 'Africa/Cairo' });
    mockPrisma.shiftAssignment.findFirst.mockResolvedValue(null);
    mockPrisma.user.findMany.mockResolvedValue([]);
  });

  test('1. rejects minutes 15 and 600 and empty reason', async () => {
    await expect(
      shiftService.requestOvertime({
        companyId: 'comp-1',
        userId: 'user-1',
        minutes: 15,
        reason: 'متابعة عميل',
      })
    ).rejects.toThrow('المدة لازم تكون بين ٣٠ دقيقة و٨ ساعات');

    await expect(
      shiftService.requestOvertime({
        companyId: 'comp-1',
        userId: 'user-1',
        minutes: 600,
        reason: 'متابعة عميل',
      })
    ).rejects.toThrow('المدة لازم تكون بين ٣٠ دقيقة و٨ ساعات');

    await expect(
      shiftService.requestOvertime({
        companyId: 'comp-1',
        userId: 'user-1',
        minutes: 60,
        reason: '   ',
      })
    ).rejects.toThrow('يرجى كتابة سبب الوردية الإضافية');

    expect(mockPrisma.overtimeSession.create).not.toHaveBeenCalled();
  });

  test('2. creates REQUESTED with requestedMinutes=90, requestedEndAt = requestedStartAt + 90min, deviceId saved', async () => {
    mockPrisma.overtimeSession.findFirst.mockResolvedValue(null);
    mockPrisma.overtimeSession.create.mockImplementation(async ({ data }) => ({
      id: 'ot-req-1',
      ...data,
      user: { id: 'user-1', firstName: 'أحمد', lastName: 'علي', email: 'a@example.com' },
    }));

    const res = await shiftService.requestOvertime({
      companyId: 'comp-1',
      userId: 'user-1',
      deviceId: 'dev-personal-1',
      minutes: 90,
      reason: 'تسليم تقارير عاجلة',
      taskSummary: 'تجهيز التقرير الشهري',
    });

    expect(res.success).toBe(true);
    expect(mockPrisma.overtimeSession.create).toHaveBeenCalledTimes(1);
    const createData = mockPrisma.overtimeSession.create.mock.calls[0][0].data;
    expect(createData.status).toBe('REQUESTED');
    expect(createData.requestedMinutes).toBe(90);
    expect(createData.deviceId).toBe('dev-personal-1');
    expect(createData.requestedEndAt.getTime() - createData.requestedStartAt.getTime()).toBe(90 * 60000);
    expect(res.session.status).toBe('REQUESTED');
  });

  test('3. a second request while one is open returns alreadyPending:true and create is NOT called again', async () => {
    const existingOpen = {
      id: 'ot-open-1',
      companyId: 'comp-1',
      userId: 'user-1',
      status: 'REQUESTED',
      requestedMinutes: 60,
      reason: 'طلب حالي',
    };
    mockPrisma.overtimeSession.findFirst.mockResolvedValueOnce(existingOpen);

    const res = await shiftService.requestOvertime({
      companyId: 'comp-1',
      userId: 'user-1',
      deviceId: 'dev-1',
      minutes: 60,
      reason: 'طلب جديد مكرر',
    });

    expect(res.success).toBe(true);
    expect(res.alreadyPending).toBe(true);
    expect(res.session).toEqual(existingOpen);
    expect(mockPrisma.overtimeSession.create).not.toHaveBeenCalled();
  });

  test('4. approving a REQUESTED row stores status:APPROVED, approvedBy, decidedAt', async () => {
    const futureEnd = new Date(Date.now() + 60 * 60000);
    mockPrisma.overtimeSession.findFirst.mockResolvedValue({
      id: 'ot-1',
      companyId: 'comp-1',
      userId: 'user-1',
      status: 'REQUESTED',
      requestedEndAt: futureEnd,
    });
    mockPrisma.overtimeSession.update.mockImplementation(async ({ data }) => ({
      id: 'ot-1',
      ...data,
    }));

    const updated = await shiftService.updateOvertimeStatus({
      companyId: 'comp-1',
      sessionId: 'ot-1',
      status: 'APPROVED',
      approvedByUserId: 'mgr-1',
    });

    expect(mockPrisma.overtimeSession.update).toHaveBeenCalledTimes(1);
    const updateData = mockPrisma.overtimeSession.update.mock.calls[0][0].data;
    expect(updateData.status).toBe('APPROVED');
    expect(updateData.approvedBy).toBe('mgr-1');
    expect(updateData.decidedAt).toBeInstanceOf(Date);
    expect(updated.status).toBe('APPROVED');
  });

  test('5. approving after requestedEndAt <= now updates the row to EXPIRED and throws', async () => {
    const pastEnd = new Date(Date.now() - 60000);
    mockPrisma.overtimeSession.findFirst.mockResolvedValue({
      id: 'ot-expired-1',
      companyId: 'comp-1',
      userId: 'user-1',
      status: 'REQUESTED',
      requestedEndAt: pastEnd,
    });
    mockPrisma.overtimeSession.update.mockResolvedValue({
      id: 'ot-expired-1',
      status: 'EXPIRED',
    });

    await expect(
      shiftService.updateOvertimeStatus({
        companyId: 'comp-1',
        sessionId: 'ot-expired-1',
        status: 'APPROVED',
        approvedByUserId: 'mgr-1',
      })
    ).rejects.toThrow('انتهت نافذة الوردية الإضافية المطلوبة');

    expect(mockPrisma.overtimeSession.update).toHaveBeenCalledTimes(1);
    expect(mockPrisma.overtimeSession.update.mock.calls[0][0].data.status).toBe('EXPIRED');
  });

  test('6. getTodayShiftStatus returns overtimeUntil when approved row matches caller device and null when session.deviceId differs', async () => {
    const futureEnd = new Date(Date.now() + 2 * 3600000);
    const approvedRow = {
      id: 'ot-app-1',
      companyId: 'comp-1',
      userId: 'user-1',
      deviceId: 'dev-A',
      status: 'APPROVED',
      requestedMinutes: 120,
      requestedEndAt: futureEnd,
    };

    // Matching device -> overtimeUntil returned
    mockPrisma.overtimeSession.findFirst
      .mockResolvedValueOnce(null) // activeOvertime
      .mockResolvedValueOnce(null) // pendingRow
      .mockResolvedValueOnce(approvedRow); // approvedWindow

    const resMatch = await shiftService.getTodayShiftStatus({
      companyId: 'comp-1',
      userId: 'user-1',
      deviceId: 'dev-A',
    });
    expect(resMatch.overtimeUntil).toBe(futureEnd.toISOString());

    // Different device -> overtimeUntil null
    mockPrisma.overtimeSession.findFirst
      .mockResolvedValueOnce(null) // activeOvertime
      .mockResolvedValueOnce(null) // pendingRow
      .mockResolvedValueOnce(approvedRow); // approvedWindow

    const resMismatch = await shiftService.getTodayShiftStatus({
      companyId: 'comp-1',
      userId: 'user-1',
      deviceId: 'dev-B',
    });
    expect(resMismatch.overtimeUntil).toBeNull();
  });

  test('7. getTodayShiftStatus calls updateMany for stale REQUESTED and returns pendingOvertimeRequest with the 6 keys', async () => {
    const start = new Date(Date.now() - 10 * 60000);
    const end = new Date(Date.now() + 50 * 60000);
    mockPrisma.overtimeSession.findFirst
      .mockResolvedValueOnce(null) // activeOvertime
      .mockResolvedValueOnce({
        id: 'ot-pend-1',
        requestedMinutes: 60,
        requestedStartAt: start,
        requestedEndAt: end,
        reason: 'مهمة عاجلة',
        status: 'REQUESTED',
        extraFieldIgnored: 'should-not-appear',
      })
      .mockResolvedValueOnce(null); // approvedWindow

    const res = await shiftService.getTodayShiftStatus({
      companyId: 'comp-1',
      userId: 'user-1',
      deviceId: 'dev-A',
    });

    expect(mockPrisma.overtimeSession.updateMany).toHaveBeenCalledTimes(1);
    const updateManyArg = mockPrisma.overtimeSession.updateMany.mock.calls[0][0];
    expect(updateManyArg.where.status).toBe('REQUESTED');
    expect(updateManyArg.data.status).toBe('EXPIRED');

    expect(res.pendingOvertimeRequest).toEqual({
      id: 'ot-pend-1',
      requestedMinutes: 60,
      requestedStartAt: start.toISOString(),
      requestedEndAt: end.toISOString(),
      reason: 'مهمة عاجلة',
      status: 'REQUESTED',
    });
    expect(Object.keys(res.pendingOvertimeRequest).sort()).toEqual([
      'id',
      'reason',
      'requestedEndAt',
      'requestedMinutes',
      'requestedStartAt',
      'status',
    ]);
  });

  test('8. listOvertimeSessions attaches approvedByName resolved from user.findMany', async () => {
    mockPrisma.overtimeSession.count.mockResolvedValue(2);
    mockPrisma.overtimeSession.findMany.mockResolvedValue([
      { id: 'ot-1', status: 'APPROVED', approvedBy: 'mgr-1' },
      { id: 'ot-2', status: 'REQUESTED', approvedBy: null },
    ]);
    mockPrisma.user.findMany.mockResolvedValue([
      { id: 'mgr-1', firstName: 'محمد', lastName: 'سعيد' },
    ]);

    const res = await shiftService.listOvertimeSessions({ companyId: 'comp-1' });

    expect(mockPrisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.user.findMany.mock.calls[0][0].where).toEqual({
      id: { in: ['mgr-1'] },
      companyId: 'comp-1',
    });
    expect(res.sessions[0].approvedByName).toBe('محمد سعيد');
    expect(res.sessions[1].approvedByName).toBeNull();
  });
});
