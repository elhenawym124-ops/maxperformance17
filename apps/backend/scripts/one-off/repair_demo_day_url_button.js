#!/usr/bin/env node
'use strict';
/**
 * 🩹 إصلاح زر «الوصول للورشة» في قوالب الديمو داي.
 *
 * المشكلة: القالب المعتمد في ميتا اتنشر والرابط جواه `{{1}}` بالحرف
 * (ميتا خزّنته static → %7B%7B1%7D%7D → 404 لكل ولي أمر).
 * الحل: قالب ميتا جديد بزرار URL متغيّر (urlVariable = demoDayId) + زر
 * «تعديل الحجز»، ثم ربط الصف بالقالب الجديد بعد ما يتعتمد.
 *
 * آمن للتشغيل المتكرر:
 *  - لو زرار الرابط متغيّر بالفعل → تخطي.
 *  - لو فيه قالب سابق معتمد بنفس الإصلاح → يربطه بدل إنشاء واحد جديد.
 *  - لو فيه قالب قيد المراجعة → يستنى (أو يخرج) بدل ما يعمل نسخة تانية.
 *
 * الاستخدام (على السيرفر من /var/www/backend2):
 *   node scripts/one-off/repair_demo_day_url_button.js --dry
 *   node scripts/one-off/repair_demo_day_url_button.js --apply [--company <slug|id>] [--wait-bind 300]
 *   node scripts/one-off/repair_demo_day_url_button.js --status --template <metaName>
 *   node scripts/one-off/repair_demo_day_url_button.js --bind --template <metaName>
 */
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { createMetaTemplateFromLocal } = require('../../controller/whatsappNotificationController');
const { buildMetaTemplatePayload } = require('../../utils/metaTemplatePayload');
const MetaCloudProvider = require('../../services/whatsapp/providers/MetaCloudProvider');

const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const flag = (name) => process.argv.includes(name);

const EVENT = arg('--event') || 'education_demo_day_registered';
const MODE = flag('--apply') ? 'apply' : flag('--bind') ? 'bind' : flag('--status') ? 'status' : 'dry';
const COMPANY = arg('--company');
const TEMPLATE_NAME = arg('--template');
const WAIT_BIND = Math.max(0, parseInt(arg('--wait-bind') || '0', 10) || 0);
const BASE = String(process.env.APP_URL || 'https://maxp.online').replace(/\/+$/, '');
const JOIN_URL = `${BASE}/api/v1/education/demo-day/public/join/{{1}}`;

const parseButtons = (raw) => {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
};
const typeOf = (b) => String(b?.type || b?.action || '').toUpperCase();
const hasUrlPattern = (b) => typeOf(b) === 'URL' && /\{\{\s*1\s*\}\}/.test(String(b?.url || ''));
// الصف سليم فقط لو الرابط فيه {{1}} ومعاه urlVariable — من غير اسم المتغيّر
// المُرسِل مش بيبعت قيمة الزرار وميتا كانت خزّنته static (ده أصل المشكلة).
const isDynamicUrlButton = (b) => hasUrlPattern(b) && Boolean(String(b?.urlVariable || '').trim());
const hasDynamicUrl = (metaTemplate) => {
  const buttons = ((metaTemplate?.components || []).find((c) => String(c.type || '').toUpperCase() === 'BUTTONS')?.buttons) || [];
  return (Array.isArray(buttons) ? buttons : []).some(hasUrlPattern);
};
const isPending = (t) => ['PENDING', 'IN_APPEAL', 'PENDING_DELETION'].includes(String(t?.status || '').toUpperCase());

/** زرار رابط متغيّر + «تعديل الحجز» + أي أزرار سريعة موجودة (حد أقصى 3). */
function buildRepairedButtons(existingRaw) {
  const quick = parseButtons(existingRaw)
    .filter((b) => typeOf(b) !== 'URL' && String(b?.text || '').trim());
  const hasEdit = quick.some((b) => String(b.text || '').includes('تعديل'));
  return [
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
  ].slice(0, 3);
}

async function resolveCompany(prisma, raw) {
  if (!raw) return null;
  return prisma.company.findFirst({
    where: { OR: [{ id: String(raw) }, { slug: String(raw) }] },
    select: { id: true, slug: true, name: true },
  });
}

async function findSession(prisma, companyId) {
  return prisma.whatsAppSession.findFirst({
    where: { companyId, provider: 'META_CLOUD', status: 'CONNECTED' },
    orderBy: { updatedAt: 'desc' },
  });
}

async function bindRow(prisma, row, metaTemplate, buttons) {
  const canonicalTemplate = require('../../services/educationNotificationService').NOTIFICATION_TEMPLATES?.[EVENT];
  const canonicalContent = typeof canonicalTemplate === 'string'
    ? canonicalTemplate
    : (canonicalTemplate?.parent || '');
  const content = String(row.content || '').trim() || canonicalContent;
  const built = buildMetaTemplatePayload({ ...row, content, hasButtons: true, buttons: JSON.stringify(buttons) });
  await prisma.whatsAppNotificationTemplate.update({
    where: { id: row.id },
    data: {
      content,
      hasButtons: true,
      buttons: JSON.stringify(buttons),
      metaTemplateName: metaTemplate.name,
      metaTemplateId: metaTemplate.id || row.metaTemplateId,
      metaTemplateLanguage: metaTemplate.language || 'ar',
      metaTemplateStatus: 'APPROVED',
      variables: built.variableOrder || row.variables,
      updatedAt: new Date(),
    },
  });
  console.log(`  ↳ ✅ اتربط الصف ${row.id} بالقالب المعتمد ${metaTemplate.name}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForApproval(sessionId, name, seconds) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    const templates = await MetaCloudProvider.listTemplates(sessionId).catch(() => []);
    const found = (templates || []).find((t) => t.name === name);
    const status = String(found?.status || '').toUpperCase();
    if (status === 'APPROVED') return found;
    if (status === 'REJECTED') {
      console.log(`  ↳ ❌ ميتا رفضت القالب ${name}`);
      return null;
    }
    await sleep(20000);
  }
  return null;
}

async function main() {
  const prisma = getSharedPrismaClient();
  const company = await resolveCompany(prisma, COMPANY);

  const rows = await prisma.whatsAppNotificationTemplate.findMany({
    where: { eventType: EVENT, isActive: true, ...(company ? { companyId: company.id } : {}) },
    orderBy: { updatedAt: 'desc' },
    take: 50,
  });

  console.log(`[REPAIR] event=${EVENT} mode=${MODE} company=${company ? company.slug || company.id : 'ALL'} rows=${rows.length} wait=${WAIT_BIND}s`);

  if (!rows.length) {
    console.log('لا يوجد صف قالب مطابق.');
    return;
  }

  for (const row of rows) {
    const buttons = parseButtons(row.buttons);
    const localOk = buttons.some(isDynamicUrlButton);
    const session = await findSession(prisma, row.companyId);
    const templates = session ? await MetaCloudProvider.listTemplates(session.id).catch(() => []) : [];
    // 🔑 الحكم على القالب المعتمد نفسه مش على JSON المحلي: الصف ممكن يكون فيه
    // urlVariable لكن ميتا خزّنت الرابط static (اللي حصل فعلًا) — ووقتها الزرار ميت.
    const boundTemplate = (templates || []).find((t) => t.name === row.metaTemplateName);
    const metaOk = boundTemplate ? hasDynamicUrl(boundTemplate) : false;
    const healthy = localOk && metaOk;
    const boundUrlButton = ((boundTemplate?.components || [])
      .find((c) => String(c.type || '').toUpperCase() === 'BUTTONS')?.buttons || [])
      .find((b) => typeOf(b) === 'URL');
    console.log(`- ${row.id} | ${row.metaTemplateName || '(غير مربوط)'} | ${row.metaTemplateStatus || '-'} | buttons=${buttons.length} | localDynamic=${localOk} | metaDynamic=${metaOk} | dynamic=${healthy}`);
    if (boundUrlButton) {
      console.log(`  ↳ meta-url=${String(boundUrlButton.url || '').slice(-48)} | sample=${JSON.stringify(boundUrlButton.example || null).slice(0, 80)}`);
    }

    if (MODE === 'dry' || MODE === 'status' || MODE === 'bind') continue;
    if (healthy) {
      console.log('  ↳ سليم بالفعل — تخطي.');
      continue;
    }
    if (!session) {
      console.log('  ↳ مفيش جلسة META_CLOUD متصلة — تخطي.');
      continue;
    }

    const repaired = buildRepairedButtons(row.buttons);
    // الصفوف اللي اتزامنت من ميتا بتكون content فاضي — نستخدم النص المعتمد
    // من خدمة إشعارات التعليم بدل ما نبعت body فاضي لميتا (مرفوض).
    const canonicalTemplate = require('../../services/educationNotificationService').NOTIFICATION_TEMPLATES?.[EVENT];
    const canonicalContent = typeof canonicalTemplate === 'string'
      ? canonicalTemplate
      : (canonicalTemplate?.parent || '');
    const content = String(row.content || '').trim() || canonicalContent;
    if (!content) {
      console.log('  ↳ مفيش نص للقالب (content فاضي) — تخطي.');
      continue;
    }
    const baseName = String(row.metaTemplateName || row.eventType || row.name || '')
      .toLowerCase().replace(/[^a-z0-9_]/g, '_');

    const candidates = (templates || []).filter((t) => baseName && String(t.name || '').startsWith(baseName));

    const approved = candidates.find((t) => String(t.status || '').toUpperCase() === 'APPROVED' && hasDynamicUrl(t));
    if (approved) {
      console.log(`  ↳ لقيت قالب معتمد بنفس الإصلاح: ${approved.name} — بربطه.`);
      await bindRow(prisma, row, approved, repaired);
      continue;
    }

    const pending = candidates.find((t) => isPending(t) && hasDynamicUrl(t));
    if (pending) {
      console.log(`  ↳ فيه قالب قيد المراجعة: ${pending.name} (${pending.status}) — مفيش إنشاء جديد.`);
      if (WAIT_BIND > 0) {
        const approvedLater = await waitForApproval(session.id, pending.name, WAIT_BIND);
        if (approvedLater) await bindRow(prisma, row, approvedLater, repaired);
        else console.log('  ↳ لسه مش معتمد — هيت bind في تشغيل تاني.');
      }
      continue;
    }

    console.log(`  ↳ إنشاء قالب جديد بزرار URL متغيّر (${JOIN_URL})`);
    const created = await createMetaTemplateFromLocal(session.id, {
      ...row,
      content,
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
      variantErrors: created.variantErrors,
    }, null, 2));

    if (WAIT_BIND > 0 && created.metaName) {
      const approvedLater = await waitForApproval(session.id, created.metaName, WAIT_BIND);
      if (approvedLater) await bindRow(prisma, row, approvedLater, repaired);
      else console.log('  ↳ القالب اتعمل بس لسه قيد المراجعة — الـ bind في تشغيل تاني.');
    }
  }

  if (MODE !== 'status' && MODE !== 'bind') return;

  if (!TEMPLATE_NAME) {
    console.log('--template مطلوب في وضع status/bind');
    return;
  }

  for (const row of rows) {
    const session = await findSession(prisma, row.companyId);
    if (!session) continue;
    const templates = await MetaCloudProvider.listTemplates(session.id).catch(() => []);
    const found = (templates || []).find((t) => t.name === TEMPLATE_NAME);
    const status = found ? String(found.status || '').toUpperCase() : null;
    console.log(`- row ${row.id} (${row.metaTemplateName}) → ${TEMPLATE_NAME}: ${status || 'NOT_FOUND'}`);
    if (MODE === 'bind' && status === 'APPROVED') {
      await bindRow(prisma, row, found, buildRepairedButtons(row.buttons));
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error('REPAIR_ERROR', e?.message || e, e?.variantErrors || ''); process.exit(1); });
