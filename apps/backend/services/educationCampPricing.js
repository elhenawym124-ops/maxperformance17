/**
 * Camp price by the child's age. The academy already keeps one package per age group,
 * so a camp linked to a subject takes its prices from that subject's group packages.
 * A camp without a subject, or with packages that contradict each other, keeps its own price.
 */
const isCamp = (event) => String(event?.eventType || '').toUpperCase() === 'CAMP';

const agePricesOf = (packages) => {
  const tiers = packages
    .map(({ ageFrom, ageTo, price }) => ({ ageFrom, ageTo, price }))
    .sort((a, b) => a.ageFrom - b.ageFrom);
  const unclear = tiers.some((tier, i) => tier.ageTo < tier.ageFrom
    || (i > 0 && tier.ageFrom <= tiers[i - 1].ageTo));
  return unclear ? [] : tiers;
};

/** Adds `agePrices` to the camps that have them; every other event comes back untouched. */
const withAgePrices = async (prisma, companyId, events) => {
  const subjectIds = [...new Set(
    events.filter((event) => isCamp(event) && event.subjectId).map((event) => String(event.subjectId))
  )];
  if (!subjectIds.length) return events;

  const packages = await prisma.educationPackage.findMany({
    where: {
      companyId,
      subjectId: { in: subjectIds },
      isActive: true,
      price: { gt: 0 },
      ageFrom: { not: null },
      ageTo: { not: null },
      NOT: { packageType: 'PRIVATE' },
    },
    select: { subjectId: true, ageFrom: true, ageTo: true, price: true },
  });

  return events.map((event) => {
    if (!isCamp(event) || !event.subjectId) return event;
    const agePrices = agePricesOf(packages.filter((pkg) => pkg.subjectId === String(event.subjectId)));
    return agePrices.length ? { ...event, agePrices } : event;
  });
};

module.exports = { withAgePrices };
