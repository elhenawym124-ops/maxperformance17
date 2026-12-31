const { getSharedPrismaClient } = require('./sharedDatabase');

class DeviceService {
  constructor() {
    this.prisma = null;
    this.tableEnsured = false;
  }

  getDb() {
    if (!this.prisma) {
      this.prisma = getSharedPrismaClient();
    }
    return this.prisma;
  }

  /**
   * Defensive DDL: Ensures user_devices table exists even before schema push
   */
  async ensureTable() {
    if (this.tableEnsured) return;
    try {
      const db = this.getDb();
      await db.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "user_devices" (
          "id" TEXT NOT NULL,
          "companyId" TEXT NOT NULL,
          "userId" TEXT NOT NULL,
          "fingerprint" TEXT NOT NULL,
          "deviceName" TEXT NOT NULL,
          "deviceType" TEXT NOT NULL DEFAULT 'PERSONAL',
          "clientType" TEXT NOT NULL DEFAULT 'DESKTOP',
          "osVersion" TEXT,
          "appVersion" TEXT,
          "ipAddress" TEXT,
          "isApproved" BOOLEAN NOT NULL DEFAULT true,
          "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "user_devices_pkey" PRIMARY KEY ("id")
        );
      `);

      await db.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "user_devices_companyId_fingerprint_key" 
        ON "user_devices" ("companyId", "fingerprint");
      `);

      await db.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "user_devices_companyId_userId_idx" 
        ON "user_devices" ("companyId", "userId");
      `);

      await db.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "user_devices_fingerprint_idx" 
        ON "user_devices" ("fingerprint");
      `);

      this.tableEnsured = true;
    } catch (err) {
      // Table already exists or permission constraint — log debug and continue
      if (process.env.NODE_ENV === 'development') {
        console.debug('[DeviceService] ensureTable notice:', err.message);
      }
      this.tableEnsured = true;
    }
  }

  /**
   * One-time or heartbeat registration of a user device
   */
  async registerDevice({
    companyId,
    userId,
    fingerprint,
    deviceName,
    clientType = 'DESKTOP',
    osVersion,
    appVersion,
    ipAddress,
  }) {
    if (!companyId || !userId || !fingerprint) {
      throw new Error('companyId, userId, and fingerprint are required');
    }

    await this.ensureTable();
    const db = this.getDb();
    const cleanFingerprint = String(fingerprint).trim();
    const cleanDeviceName = String(deviceName || 'جهاز غير مسمّى').slice(0, 100);

    const existing = await db.userDevice.findUnique({
      where: {
        companyId_fingerprint: {
          companyId,
          fingerprint: cleanFingerprint,
        },
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            role: true,
          },
        },
      },
    });

    if (existing) {
      const updated = await db.userDevice.update({
        where: { id: existing.id },
        data: {
          userId, // sync ownership in case employee account changed
          deviceName: cleanDeviceName || existing.deviceName,
          osVersion: osVersion ? String(osVersion).slice(0, 100) : existing.osVersion,
          appVersion: appVersion ? String(appVersion).slice(0, 50) : existing.appVersion,
          ipAddress: ipAddress || existing.ipAddress,
          clientType: clientType || existing.clientType,
          lastActiveAt: new Date(),
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              role: true,
            },
          },
        },
      });

      return {
        device: updated,
        isNew: false,
        deviceType: updated.deviceType,
        isApproved: updated.isApproved,
      };
    }

    // New device: default to PERSONAL for security
    const newDevice = await db.userDevice.create({
      data: {
        companyId,
        userId,
        fingerprint: cleanFingerprint,
        deviceName: cleanDeviceName,
        deviceType: 'PERSONAL',
        clientType: clientType || 'DESKTOP',
        osVersion: osVersion ? String(osVersion).slice(0, 100) : null,
        appVersion: appVersion ? String(appVersion).slice(0, 50) : null,
        ipAddress: ipAddress || null,
        isApproved: true,
        lastActiveAt: new Date(),
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            role: true,
          },
        },
      },
    });

    // Notify managers & admins about new device
    try {
      const userName = newDevice.user
        ? `${newDevice.user.firstName || ''} ${newDevice.user.lastName || ''}`.trim()
        : 'موظف';
      await db.notification.create({
        data: {
          companyId,
          title: 'جهاز جديد متصل بالنظام',
          message: `الموظف (${userName}) اتصل من جهاز جديد: ${cleanDeviceName} (${newDevice.clientType}) - التصنيف الافتراضي: شخصي.`,
          type: 'DEVICE_REGISTERED',
          data: {
            deviceId: newDevice.id,
            fingerprint: newDevice.fingerprint,
            deviceName: newDevice.deviceName,
            userId: newDevice.userId,
            actionUrl: '/settings?tab=devices',
          },
        },
      });

      const socketService = require('./socketService');
      const io = socketService.getIO();
      if (io) {
        io.to(`company_${companyId}`).emit('new_device_registered', {
          deviceId: newDevice.id,
          deviceName: newDevice.deviceName,
          userName,
          deviceType: newDevice.deviceType,
          createdAt: newDevice.createdAt,
        });
      }
    } catch (notifErr) {
      console.warn('[DeviceService] New device notification non-fatal error:', notifErr.message);
    }

    return {
      device: newDevice,
      isNew: true,
      deviceType: newDevice.deviceType,
      isApproved: newDevice.isApproved,
    };
  }

  /**
   * Look up device by company and fingerprint
   */
  async getDevice(companyId, fingerprint) {
    if (!companyId || !fingerprint) return null;
    await this.ensureTable();
    const db = this.getDb();
    try {
      return await db.userDevice.findUnique({
        where: {
          companyId_fingerprint: {
            companyId,
            fingerprint: String(fingerprint).trim(),
          },
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              role: true,
            },
          },
        },
      });
    } catch {
      return null;
    }
  }

  /**
   * List all company devices with filtering and pagination
   */
  async listDevices({ companyId, userId, deviceType, search, page = 1, limit = 50 }) {
    if (!companyId) return { devices: [], total: 0, page: 1, limit };
    await this.ensureTable();
    const db = this.getDb();

    const where = { companyId };
    if (userId) where.userId = userId;
    if (deviceType && ['OFFICE', 'PERSONAL'].includes(deviceType.toUpperCase())) {
      where.deviceType = deviceType.toUpperCase();
    }
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { deviceName: { contains: q, mode: 'insensitive' } },
        { fingerprint: { contains: q, mode: 'insensitive' } },
        { user: { firstName: { contains: q, mode: 'insensitive' } } },
        { user: { lastName: { contains: q, mode: 'insensitive' } } },
        { user: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const skip = Math.max(0, (Number(page) - 1) * Number(limit));
    const take = Math.min(100, Math.max(1, Number(limit)));

    const [devices, total] = await Promise.all([
      db.userDevice.findMany({
        where,
        skip,
        take,
        orderBy: [{ lastActiveAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              role: true,
            },
          },
        },
      }),
      db.userDevice.count({ where }),
    ]);

    return {
      devices,
      total,
      page: Number(page),
      limit: take,
      totalPages: Math.ceil(total / take),
    };
  }

  /**
   * Update device type (OFFICE <-> PERSONAL) or status from Admin Dashboard
   */
  async updateDevice(companyId, deviceId, { deviceType, isApproved, deviceName }) {
    if (!companyId || !deviceId) {
      throw new Error('companyId and deviceId are required');
    }
    await this.ensureTable();
    const db = this.getDb();

    const existing = await db.userDevice.findFirst({
      where: { id: deviceId, companyId },
    });

    if (!existing) {
      throw new Error('الجهاز غير موجود أو لا يتبع لهذه الشركة');
    }

    const data = {};
    if (deviceType && ['OFFICE', 'PERSONAL'].includes(deviceType.toUpperCase())) {
      data.deviceType = deviceType.toUpperCase();
    }
    if (typeof isApproved === 'boolean') {
      data.isApproved = isApproved;
    }
    if (typeof deviceName === 'string' && deviceName.trim()) {
      data.deviceName = deviceName.trim().slice(0, 100);
    }

    const updated = await db.userDevice.update({
      where: { id: deviceId },
      data,
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            role: true,
          },
        },
      },
    });

    return updated;
  }

  /**
   * Delete / Unregister device
   */
  async deleteDevice(companyId, deviceId) {
    if (!companyId || !deviceId) {
      throw new Error('companyId and deviceId are required');
    }
    await this.ensureTable();
    const db = this.getDb();

    const existing = await db.userDevice.findFirst({
      where: { id: deviceId, companyId },
    });

    if (!existing) {
      throw new Error('الجهاز غير موجود');
    }

    return db.userDevice.delete({
      where: { id: deviceId },
    });
  }

  /**
   * Device movement & attendance attempt failure report (location, device, and failure reasons)
   */
  async getDeviceActivityReport({
    companyId,
    startDate,
    endDate,
    userId,
    deviceId,
    fingerprint,
    result,
    page = 1,
    limit = 50,
  }) {
    if (!companyId) {
      return { summary: {}, devices: [], attempts: [], pagination: { page: 1, limit: 50, total: 0, pages: 1 } };
    }
    await this.ensureTable();
    const db = this.getDb();

    const where = { companyId };
    if (userId) where.userId = userId;
    if (deviceId) where.deviceId = deviceId;
    if (fingerprint) where.deviceFingerprint = String(fingerprint).trim();
    if (result && String(result).toUpperCase() !== 'ALL') {
      where.result = String(result).toUpperCase();
    }
    if (startDate || endDate) {
      where.attendanceDate = {};
      if (startDate) where.attendanceDate.gte = new Date(startDate);
      if (endDate) where.attendanceDate.lte = new Date(endDate);
    }

    const take = Math.min(200, Math.max(1, Number(limit) || 50));
    const currentPage = Math.max(1, Number(page) || 1);
    const skip = (currentPage - 1) * take;

    const [attempts, registeredDevices, totalCount] = await Promise.all([
      db.hrAttendanceAttempt.findMany({
        where,
        orderBy: { attemptedAt: 'desc' },
        take: 1000,
      }),
      db.userDevice.findMany({
        where: { companyId, ...(userId ? { userId } : {}) },
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { lastActiveAt: 'desc' },
      }),
      db.hrAttendanceAttempt.count({ where }),
    ]);

    const userIds = [...new Set(attempts.map((a) => a.userId))];
    const [users, employees, attendances] = userIds.length
      ? await Promise.all([
          db.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, firstName: true, lastName: true, email: true },
          }),
          db.employee.findMany({
            where: { companyId, userId: { in: userIds } },
            select: { id: true, userId: true, employeeNumber: true },
          }),
          db.attendance.findMany({
            where: {
              companyId,
              userId: { in: userIds },
              ...(where.attendanceDate ? { date: where.attendanceDate } : {}),
            },
            select: { userId: true, date: true, checkIn: true, lateMinutes: true, status: true },
          }),
        ])
      : [[], [], []];

    const userMap = new Map(users.map((u) => [u.id, u]));
    const empMap = new Map(employees.map((e) => [e.userId, e]));
    const deviceByFp = new Map(registeredDevices.map((d) => [d.fingerprint, d]));
    const deviceById = new Map(registeredDevices.map((d) => [d.id, d]));
    const attByUserDay = new Map(
      attendances.map((a) => {
        const dStr = a.date instanceof Date ? a.date.toISOString().slice(0, 10) : String(a.date).slice(0, 10);
        return [`${a.userId}_${dStr}`, a];
      }),
    );

    const byResult = {};
    const deviceStats = new Map();

    for (const dev of registeredDevices) {
      deviceStats.set(dev.fingerprint, {
        deviceId: dev.id,
        fingerprint: dev.fingerprint,
        deviceName: dev.deviceName,
        deviceType: dev.deviceType,
        clientType: dev.clientType,
        isApproved: dev.isApproved,
        ownerUserId: dev.userId,
        ownerName: dev.user ? `${dev.user.firstName || ''} ${dev.user.lastName || ''}`.trim() : null,
        lastActiveAt: dev.lastActiveAt,
        totalAttempts: 0,
        successAttempts: 0,
        failedAttempts: 0,
        failureBreakdown: {},
        lastAttemptAt: null,
      });
    }

    const enrichedAttempts = attempts.map((a) => {
      const rKey = String(a.result || 'ERROR');
      byResult[rKey] = (byResult[rKey] || 0) + 1;

      const dStr = a.attendanceDate instanceof Date
        ? a.attendanceDate.toISOString().slice(0, 10)
        : String(a.attendanceDate).slice(0, 10);
      const dayAtt = attByUserDay.get(`${a.userId}_${dStr}`);
      const u = userMap.get(a.userId);
      const emp = empMap.get(a.userId);
      const dev = (a.deviceId && deviceById.get(a.deviceId)) || (a.deviceFingerprint && deviceByFp.get(a.deviceFingerprint)) || null;
      const fpKey = a.deviceFingerprint || dev?.fingerprint || `untracked:${a.deviceType || 'UNKNOWN'}:${a.userId}`;

      if (!deviceStats.has(fpKey)) {
        deviceStats.set(fpKey, {
          deviceId: a.deviceId || dev?.id || null,
          fingerprint: a.deviceFingerprint || dev?.fingerprint || null,
          deviceName: a.deviceName || dev?.deviceName || (a.deviceType ? `جهاز (${a.deviceType})` : 'بدون بصمة جهاز'),
          deviceType: a.deviceType || dev?.deviceType || 'UNKNOWN',
          clientType: dev?.clientType || null,
          isApproved: dev?.isApproved ?? null,
          ownerUserId: a.userId,
          ownerName: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : null,
          lastActiveAt: dev?.lastActiveAt || a.attemptedAt,
          totalAttempts: 0,
          successAttempts: 0,
          failedAttempts: 0,
          failureBreakdown: {},
          lastAttemptAt: null,
        });
      }
      const stat = deviceStats.get(fpKey);
      stat.totalAttempts += 1;
      if (rKey === 'SUCCESS') {
        stat.successAttempts += 1;
      } else {
        stat.failedAttempts += 1;
        stat.failureBreakdown[rKey] = (stat.failureBreakdown[rKey] || 0) + 1;
      }
      if (!stat.lastAttemptAt || new Date(a.attemptedAt) > new Date(stat.lastAttemptAt)) {
        stat.lastAttemptAt = a.attemptedAt;
      }

      return {
        id: a.id,
        userId: a.userId,
        userName: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : 'غير معروف',
        employeeCode: emp?.employeeNumber || null,
        attendanceDate: dStr,
        attemptedAt: a.attemptedAt,
        action: a.action,
        result: rKey,
        reason: a.reason,
        deviceId: a.deviceId || dev?.id || null,
        deviceFingerprint: a.deviceFingerprint || dev?.fingerprint || null,
        deviceName: a.deviceName || dev?.deviceName || null,
        deviceType: a.deviceType || dev?.deviceType || null,
        clientIp: a.clientIp,
        latitude: a.latitude,
        longitude: a.longitude,
        accuracyMeters: a.accuracyMeters,
        distanceMeters: a.distanceMeters,
        effectiveDistanceMeters: a.effectiveDistanceMeters,
        allowedRadiusMeters: a.allowedRadiusMeters,
        branchIpMatch: a.branchIpMatch,
        hasSuccessfulAttendanceSameDay: Boolean(dayAtt?.checkIn),
        sameDayLateMinutes: dayAtt?.lateMinutes ?? null,
      };
    });

    const failedAttemptsTotal = enrichedAttempts.filter((a) => a.result !== 'SUCCESS').length;
    const failedWithSameDaySuccess = enrichedAttempts.filter(
      (a) => a.result !== 'SUCCESS' && a.hasSuccessfulAttendanceSameDay,
    ).length;

    return {
      summary: {
        totalAttempts: totalCount,
        sampledAttempts: enrichedAttempts.length,
        successAttempts: enrichedAttempts.length - failedAttemptsTotal,
        failedAttempts: failedAttemptsTotal,
        failedWithSameDaySuccess,
        byResult,
        registeredDevicesCount: registeredDevices.length,
      },
      devices: Array.from(deviceStats.values()).sort((a, b) => b.totalAttempts - a.totalAttempts),
      attempts: enrichedAttempts.slice(skip, skip + take),
      pagination: {
        page: currentPage,
        limit: take,
        total: enrichedAttempts.length,
        pages: Math.ceil(enrichedAttempts.length / take) || 1,
      },
    };
  }
}

module.exports = new DeviceService();
