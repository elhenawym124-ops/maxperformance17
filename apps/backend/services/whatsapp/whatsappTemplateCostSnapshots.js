function toDayDate(day) {
  return new Date(`${day}T00:00:00.000Z`);
}

function toDayString(value) {
  return value.toISOString().slice(0, 10);
}

function roundCost(value) {
  return Number((Number(value) || 0).toFixed(6));
}

async function storeTemplateCostSnapshots(prisma, {
  companyId,
  wabaId,
  currency,
  dailyByTemplate,
  templatesById,
  mutableDays,
}) {
  const rows = [];
  for (const [templateId, days] of dailyByTemplate) {
    const template = templatesById.get(templateId);
    if (!template) continue;
    for (const [day, metrics] of days) {
      rows.push({
        companyId,
        wabaId,
        templateId,
        day: toDayDate(day),
        templateName: template.name || 'بدون اسم',
        language: template.language || null,
        category: template.category || null,
        status: template.status || null,
        currency: currency || null,
        cost: roundCost(metrics.cost),
        delivered: Number(metrics.delivered) || 0,
        sent: Number(metrics.sent) || 0,
        _day: day,
      });
    }
  }
  if (rows.length === 0) return { stored: 0, immutable: 0, mutable: 0 };

  const mutable = rows.filter((row) => mutableDays.has(row._day));
  const immutable = rows.filter((row) => !mutableDays.has(row._day));
  if (immutable.length > 0) {
    await prisma.whatsAppTemplateCostSnapshot.createMany({
      data: immutable.map(({ _day, ...row }) => row),
      skipDuplicates: true,
    });
  }
  for (const row of mutable) {
    const { _day, ...data } = row;
    await prisma.whatsAppTemplateCostSnapshot.upsert({
      where: {
        companyId_wabaId_templateId_day: {
          companyId,
          wabaId,
          templateId: data.templateId,
          day: data.day,
        },
      },
      update: {
        templateName: data.templateName,
        language: data.language,
        category: data.category,
        status: data.status,
        currency: data.currency,
        cost: data.cost,
        delivered: data.delivered,
        sent: data.sent,
      },
      create: data,
    });
  }
  return { stored: rows.length, immutable: immutable.length, mutable: mutable.length };
}

async function loadTemplateCostSnapshots(prisma, { companyId, wabaId, startDate, endDate }) {
  const rows = await prisma.whatsAppTemplateCostSnapshot.findMany({
    where: {
      companyId,
      wabaId,
      day: { gte: toDayDate(startDate), lte: toDayDate(endDate) },
    },
    select: {
      templateId: true,
      templateName: true,
      language: true,
      category: true,
      status: true,
      currency: true,
      cost: true,
      delivered: true,
      sent: true,
      day: true,
    },
    orderBy: { day: 'desc' },
  });
  const daysPresent = new Set();
  const byTemplate = new Map();
  for (const row of rows) {
    daysPresent.add(toDayString(row.day));
    let item = byTemplate.get(row.templateId);
    if (!item) {
      item = {
        id: row.templateId,
        templateName: row.templateName,
        language: row.language,
        category: row.category,
        status: row.status,
        cost: 0,
        delivered: 0,
        sent: 0,
      };
      byTemplate.set(row.templateId, item);
    }
    item.cost += Number(row.cost) || 0;
    item.delivered += Number(row.delivered) || 0;
    item.sent += Number(row.sent) || 0;
  }
  return {
    rows: Array.from(byTemplate.values()).map((item) => ({ ...item, cost: roundCost(item.cost) })),
    daysPresent,
    currency: rows[0]?.currency || null,
  };
}

async function getEarliestSnapshotDay(prisma, companyId, wabaId) {
  const row = await prisma.whatsAppTemplateCostSnapshot.findFirst({
    where: { companyId, wabaId },
    select: { day: true },
    orderBy: { day: 'asc' },
  });
  return row?.day ? toDayString(row.day) : null;
}

module.exports = {
  toDayDate,
  toDayString,
  storeTemplateCostSnapshots,
  loadTemplateCostSnapshots,
  getEarliestSnapshotDay,
};
