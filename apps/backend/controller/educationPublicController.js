const sharedDatabase = require('../services/sharedDatabase');
const { hasEducationApp } = require('../middleware/requireEducationAppInstalled');

/**
 * What an education center shows on its public store: the numbered levels with their
 * ages and prices, and the open branches. Read from the center's own packages, so a
 * price changed there changes on the store too.
 * GET /api/v1/education/public/academy?companyId=
 */
const getPublicAcademy = async (req, res) => {
  try {
    const companyId = String(req.query?.companyId || '').trim();
    const prisma = sharedDatabase.getSharedPrismaClient();
    if (!companyId || !(await hasEducationApp(prisma, companyId))) {
      return res.status(404).json({ success: false, error: 'البيانات غير متاحة' });
    }

    const [packages, branches] = await Promise.all([
      prisma.educationPackage.findMany({
        where: {
          companyId,
          isActive: true,
          levelNumber: { not: null },
          price: { gt: 0 },
          NOT: { packageType: 'PRIVATE' },
          subject: { isActive: true },
        },
        orderBy: [{ levelNumber: 'asc' }, { price: 'asc' }],
        select: {
          levelNumber: true, price: true, ageFrom: true, ageTo: true,
          hoursCount: true, durationMonths: true, subject: { select: { name: true } },
        },
      }),
      prisma.branche.findMany({
        where: { companyId, isActive: true },
        orderBy: { createdAt: 'asc' },
        select: { name: true, city: true, address: true, phone: true, workingHours: true, googleMapsUrl: true },
      }),
    ]);

    // One entry per level: a second package of the same level is another way to pay for it.
    const levels = [...new Map(packages.map((pkg) => [pkg.levelNumber, pkg]).reverse()).values()]
      .sort((a, b) => a.levelNumber - b.levelNumber)
      .map((pkg) => ({
        level: pkg.levelNumber,
        name: pkg.subject?.name || '',
        price: pkg.price,
        ageFrom: pkg.ageFrom,
        ageTo: pkg.ageTo,
        hours: pkg.hoursCount,
        months: pkg.durationMonths,
      }));

    res.set('Cache-Control', 'public, max-age=300');
    return res.json({
      success: true,
      data: {
        levels,
        branches: branches.map(({ googleMapsUrl, workingHours, ...branch }) => ({
          ...branch,
          hours: workingHours,
          mapUrl: googleMapsUrl,
        })),
      },
    });
  } catch (error) {
    console.error('Error in getPublicAcademy:', error);
    return res.status(500).json({ success: false, error: 'تعذر تحميل بيانات الأكاديمية' });
  }
};

module.exports = { getPublicAcademy };
