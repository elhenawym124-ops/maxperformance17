const { getSharedPrismaClient } = require('../services/sharedDatabase');
const educationNotificationService = require('../services/educationNotificationService');

const DISALLOWED_ROLES = new Set(['SHIPPING_CLIENT', 'STUDENT', 'CUSTOMER', 'COURIER']);

const getCompanyId = (req) => {
  const userRole = String(req.user?.role || '').toUpperCase();
  if (DISALLOWED_ROLES.has(userRole)) return null;
  const headerCid = req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || req.query?.companyId;
  if (headerCid) {
    if (userRole === 'SUPER_ADMIN') return String(headerCid).trim();
    if (req.user?.companyId === headerCid) return String(headerCid).trim();
    const hasCompany = Array.isArray(req.user?.userCompanies)
      && req.user.userCompanies.some((uc) => uc.companyId === headerCid || uc.company?.id === headerCid);
    if (hasCompany) return String(headerCid).trim();
  }
  return req.user?.companyId || req.user?.effectiveCompanyId || req.user?.userCompanies?.[0]?.companyId || null;
};

/**
 * إرسال لينك اللوكيشن (خرائط الفرع أو لينك الأونلاين) للحضور المؤكدين فقط.
 * زر يدوي من صفحة الديمو داي — رسالة واحدة لكل ولي أمر مع دمج أسماء الأشقاء.
 */
const broadcastLocationLink = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const { id: demoDayId } = req.params;
    const prisma = getSharedPrismaClient();

    const events = await prisma.$queryRawUnsafe(`
      SELECT d.*, b.name AS "branchName", b.address AS "branchAddress", b.city AS "branchCity",
             b."googleMapsUrl" AS "branchGoogleMapsUrl"
      FROM "education_demo_days" d
      LEFT JOIN "branches" b ON b.id = d."branchId"
      WHERE d."id" = $1 AND d."companyId" = $2
      LIMIT 1
    `, demoDayId, companyId);
    if (!events.length) {
      return res.status(404).json({ success: false, error: 'الفعالية غير موجودة' });
    }

    const demoDay = events[0];
    const endMs = new Date(demoDay.scheduledAt).getTime()
      + (parseInt(demoDay.durationMinutes, 10) || 60) * 60000;
    if (Number.isFinite(endMs) && endMs <= Date.now()) {
      return res.status(400).json({ success: false, error: 'الفعالية انتهت — مفيش لينك يتنبعت' });
    }

    const attendees = await prisma.$queryRawUnsafe(`
      SELECT * FROM "education_demo_attendees"
      WHERE "demoDayId" = $1 AND "companyId" = $2 AND "attendanceStatus" = 'CONFIRMED'
    `, demoDayId, companyId);

    if (!attendees.length) {
      return res.status(400).json({ success: false, error: 'مفيش حضور مؤكدين في الفعالية دي لسه' });
    }

    const guardianGroups = new Map();
    for (const attendee of attendees) {
      const key = String(attendee.phone || '').replace(/\D/g, '').slice(-10) || attendee.id;
      if (!guardianGroups.has(key)) guardianGroups.set(key, []);
      guardianGroups.get(key).push(attendee);
    }

    let sent = 0;
    let failed = 0;
    for (const group of guardianGroups.values()) {
      const primary = group[0];
      const names = [...new Set(group.map((row) => String(row.studentName || '').trim()).filter(Boolean))];
      const attendeePayload = {
        ...primary,
        studentName: names.length > 4
          ? `${names.slice(0, 4).join(' و ')} (+${names.length - 4})`
          : names.join(' و ') || primary.studentName,
      };
      try {
        const result = await educationNotificationService.notifyDemoDayLocation({
          companyId,
          demoDay,
          attendee: attendeePayload,
        });
        if (result && result.success === false) failed++; else sent++;
      } catch (err) {
        failed++;
        console.warn(`[LocationBroadcast] Failed for guardian ${primary.id}:`, err.message);
      }
    }

    if (!sent && failed) {
      return res.status(502).json({
        success: false,
        error: 'فشل إرسال لينك اللوكيشن — اتأكد إن فيه جلسة واتساب متصلة للشركة',
        total: attendees.length,
        totalGuardians: guardianGroups.size,
        sent,
        failed,
      });
    }

    const parts = [`تم إرسال لينك اللوكيشن إلى ${sent} من أولياء الأمور المؤكدين`];
    if (failed) parts.push(`وفشل ${failed}`);
    res.json({
      success: true,
      message: parts.join(' — '),
      total: attendees.length,
      totalGuardians: guardianGroups.size,
      sent,
      failed,
    });
  } catch (error) {
    console.error('Error in broadcastLocationLink:', error);
    res.status(500).json({ success: false, error: 'فشل إرسال لينك اللوكيشن' });
  }
};

module.exports = { broadcastLocationLink };
