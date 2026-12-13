#!/usr/bin/env node
'use strict';
/**
 * 🩹 إصلاح زر «الوصول للورشة» في قوالب الديمو داي.
 *
 * المشكلة: القالب المعتمد في ميتا اتنشر وفي رابط الزرار `{{1}}` بالحرف
 * (ميتا خزّنته static → %7B%7B1%7D%7D → 404 لكل ولي أمر).
 * الحل: قالب ميتا جديد بزرار URL متغيّر (urlVariable = demoDayId) + زر
 * «تعديل الحجز»، وبعد ما يتعتمد نربطه بالصف.
 *
 * الاستخدام (على السيرفر، من /var/www/backend2):
 *   node scripts/one-off/repair_demo_day_url_button.js --dry
 *   node scripts/one-off/repair_demo_day_url_button.js --apply [--company <slug|id>]
 *   node scripts/one-off/repair_demo_day_url_button.js --status --template <metaName>
 *   node scripts/one-off/repair_demo_day_url_button.js --bind --template <metaName> [--company ...]
 *
 * بدون أي وسم = dry-run (قراءة فقط).
 */
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { createMetaTemplateFromLocal } = require('../../controller/whatsappNotificationController');
const { buildMetaTemplatePayload } = require('../../utils/metaTemplatePayload');

const EVENT = process.argv.includes('--event')
  ? process.argv[process.argv.indexOf('--event') + 1]
  : 'education_demo_day_registered';
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const flag = (name) => process.argv.includes(name);

const MODE = flag('--apply') ? 'apply' : flag('--bind') ? 'bind' : flag('--status') ? 'status' : 'dry';
const COMPANY = arg('--company');
const TEMPLATE_NAME = arg('--template');
const BASE = String(process.env.APP_URL || 'https://maxp.online').replace(/\/+$/, '');
const JOIN_URL = `${BASE}/api/v1/education/demo-day/public/join/{{1}}`;

const parseButtons = (raw) => {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
};

const isDynamicUrlButton = (b) =>
  String(b?.type || b?.action || '').toUpperCase() === 'URL' && /\{\{\s*1\s*\}\}/.test(String(b?.url || ''));

/** أزرار القالب الصح: زرار رابط متغيّر + «تعديل الحجز» + أي أزرار سريعة موجودة (حد أقصى 3). */
function buildRepairedButtons(existingRaw) {
  const existing = parseButtons(existingRaw).filter((b) => String(b?.type || b?.action || '').toUpperCase() !== 'URL');
  const quick = existing.filter((b) => String(b?.text || '').trim());
  const hasEdit = quick.some((b) => String(b.text || '').includes('تعديل'));
  const buttons = [
    {
      id: 'url_workshop',
      text: 'الوصول للورشة',
      action: 'URL',
      type: 'URL',
      url: JOIN_URL,
      urlVariable: 'demoDayId',
      exampleParam: 'demo_1',
    },
    ...(hasEdit ? [] : [{ id: 'edit_booking', text: 'تعديل الحجز', action: 'RESCHEDULE', type: 'QUICK_REPLY' }]),
    ...quick,
  ];
  return buttons.slice(0, 3);
}

async function resolveCompany(prisma, raw) {
  if (!raw) return null;
  return prisma.company.findFirst({ where: { OR: [{ id: String(raw) }, { slug: String(raw) }] }, select: { id: true, slug: true, name: true } });
}

async function findSession(prisma, companyId) {
  return prisma.whatsAppSession.findFirst({
    where: { companyId, provider: 'META_CLOUD', status: 'CONNECTED' },
    orderBy: { updatedAt: 'desc' },
  });
}

async function main() {
  const prisma = getSharedPrismaClient();
  const company = await resolveCompany(prisma, COMPANY);

  const rows = await prisma.whatsAppNotificationTemplate.findMany({
    where: {
      eventType: EVENT,
      isActive: true,
      ...(company ? { companyId: company.id } : {}),
    },
    orderBy: { updatedAt: 'desc' },
    take: 50,
  });

  console.log(`[REPAIR] event=${EVENT} mode=${MODE} company=${company ? company.slug || company.id : 'ALL'} rows=${rows.length}`);

  if (!rows.length) {
    console.log('لا يوجد صف قالب مطابق.');
    return;
  }

  for (const row of rows) {
    const buttons = parseButtons(row.buttons);
    const alreadyDynamic = buttons.some(isDynamicUrlButton);
    console.log(`- ${row.id} | ${row.metaTemplateName || '(غير مربوط)'} | ${row.metaTemplateStatus || '-'} | buttons=${buttons.length} | dynamic=${alreadyDynamic}`);

    if (MODE === 'dry') continue;
    if (MODE === 'status' || MODE === 'bind') continue;

    if (alreadyDynamic) {
      console.log('  ↳ سليم بالفعل — تخطي.');
      continue;
    }

    const session = await findSession(prisma, row.companyId);
    if (!session) {
      console.log('  ↳ مفيش جلسة META_CLOUD متصلة — تخطي.');
      continue;
    }

    const repaired = buildRepairedButtons(row.buttons);
    if (!repaired.length || !repaired.some(isDynamicUrlButton)) {
      console.log('  ↳ تعذّر بناء زرار الرابط — تخطي.');
      continue;
    }

    const created = await createMetaTemplateFromLocal(session.id, {
      ...row,
      hasButtons: true,
      buttons: JSON.stringify(repaired),
    }, 'UTILITY');

    console.log(JSON.stringify({
      rowId: row.id,
      oldTemplate: row.metaTemplateName,
      newTemplate: created.metaName,
      metaId: created.result?.id || null,
      variant: created.selectedVariant,
      buttons: repaired.map((b) => ({ type: b.type, text: b.text })),
      variableOrder: created.variableOrder,
      variantErrors: created.variantErrors,
    }, null, 2));
  }

  if (MODE !== 'status' && MODE !== 'bind') return;

  if (!TEMPLATE_NAME) {
    console.log('--template مطلوب في وضع status/bind');
    return;
  }

  const MetaCloudProvider = require('../../services/whatsapp/providers/MetaCloudProvider');
  for (const row of rows) {
    const session = await findSession(prisma, row.companyId);
    if (!session) continue;
    const templates = await MetaCloudProvider.listTemplates(session.id).catch(() => []);
    const found = (templates || []).find((t) => t.name === TEMPLATE_NAME);
    const status = found ? String(found.status || '').toUpperCase() : null;
    console.log(`- row ${row.id} (${row.metaTemplateName}) → ${TEMPLATE_NAME}: ${status || 'NOT_FOUND'}`);

    if (MODE === 'bind' && status === 'APPROVED') {
      const repaired = buildRepairedButtons(row.buttons);
      const built = buildMetaTemplatePayload({ ...row, hasButtons: true, buttons: JSON.stringify(repaired) });
      await prisma.whatsAppNotificationTemplate.update({
        where: { id: row.id },
        data: {
          hasButtons: true,
          buttons: JSON.stringify(repaired),
          metaTemplateName: TEMPLATE_NAME,
          metaTemplateId: found.id || row.metaTemplateId,
          metaTemplateLanguage: found.language || 'ar',
          metaTemplateStatus: 'APPROVED',
          variables: built.variableOrder || row.variables,
          updatedAt: new Date(),
        },
      });
      console.log(`  ↳ تم ربط الصف بالقالب المعتمد ${TEMPLATE_NAME}.`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error('REPAIR_ERROR', e?.message || e, e?.variantErrors || ''); process.exit(1); });
