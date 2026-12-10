/**
 * syncMetaTemplates.js
 * 🔄 مزامنة أوتوماتيكية لقوالب ميتا المعتمدة من Meta Cloud API إلى الـ DB.
 * يُستدعى من cron (كل ساعة) ليتعرّف أي قالب جديد بعد اعتماده من ميتا تلقائياً
 * دون تدخل يدوي. يربط القوالب بأحداث الطلبات (ORDER_*) والمناسبات حسب الاسم.
 */
const axios = require('axios');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { getMetaGraphApiVersion } = require('../config/metaApi');
const { decryptField } = require('../utils/fieldEncryption');
const prisma = getSharedPrismaClient();

const COMPANY_ID = process.env.SYNC_COMPANY_ID || 'cmleybpf70028juo2wwpmp8rt';
const API_VER = getMetaGraphApiVersion();

function parseArgs(argv = process.argv) {
  const args = { dry: false, company: null };
  for (let i = 2; i < argv.length; i += 1) {
    const flag = String(argv[i] || '');
    if (flag === '--dry' || flag === '--dry-run') args.dry = true;
    else if (flag === '--company') {
      args.company = String(argv[i + 1] || '').trim() || null;
      i += 1;
    }
  }
  return args;
}

// يقبل id الشركة أو الـ slug — الافتراضي نفس سلوك الكرون القديم
async function resolveCompany(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  return await prisma.company.findFirst({
    where: { OR: [{ id: value }, { slug: value }] },
    select: { id: true, slug: true },
  });
}

// خريطة أسماء القوالب الميتا الشائعة -> eventType في نظامنا
// قوالب الديمو داي (تعليم) الأول عشان الأسماء الأكثر تحديدًا تكسب قبل أي مفتاح عام
const META_NAME_TO_EVENT = {
  demo_day_registered: 'education_demo_day_registered',
  demo_day_reminder_24h: 'education_demo_day_reminder_24h',
  demo_day_reminder_2h: 'education_demo_day_reminder_2h',
  demo_day_attended_feedback: 'education_demo_day_attended_feedback',
  demo_day_no_show: 'education_demo_day_no_show',
  demo_day_updated: 'education_demo_day_updated',
  processing: 'PROCESSING',
  shipped: 'SHIPPED',
  out_for_delivery: 'OUT_FOR_DELIVERY',
  delivered: 'DELIVERED',
  cancelled: 'CANCELLED',
  returned: 'RETURNED',
  refunded: 'REFUNDED',
  confirmed: 'CONFIRMED',
  order_created: 'ORDER_CREATED',
  loyalty_points_awarded: 'LOYALTY_POINTS_AWARDED',
  loyalty_points_expired: 'LOYALTY_POINTS_EXPIRED',
  loyalty_points_redeemed: 'LOYALTY_POINTS_REDEEMED',
  loyalty_points_expiry_warning: 'LOYALTY_POINTS_EXPIRY_WARNING',
  loyalty_tier_upgraded: 'LOYALTY_TIER_UPGRADED',
  loyalty_tier_downgraded: 'LOYALTY_TIER_DOWNGRADED',
  cashback_credited: 'CASHBACK_CREDITED',
  cashback_reversed: 'CASHBACK_REVERSED',
  customer_quality_upgraded: 'CUSTOMER_QUALITY_UPGRADED',
  customer_quality_downgraded: 'CUSTOMER_QUALITY_DOWNGRADED',
  birthday_wish: 'BIRTHDAY_WISH',
  back_in_stock: 'BACK_IN_STOCK',
  new_product: 'NEW_PRODUCT',
  price_drop: 'PRICE_DROP',
  promotional: 'PROMOTIONAL',
  customer_occasion_promo: 'CUSTOMER_OCCASION_PROMO',
};

function eventFromMetaName(name) {
  if (!name) return null;
  const lower = name.toLowerCase();
  for (const [key, evt] of Object.entries(META_NAME_TO_EVENT)) {
    if (lower.includes(key)) return evt;
  }
  return null;
}

async function getSession(companyId) {
  return await prisma.whatsAppSession.findFirst({
    where: { companyId, provider: 'META_CLOUD', status: 'CONNECTED' },
  });
}

async function fetchMetaTemplates(wabaId, accessToken) {
  let all = [];
  let url = `https://graph.facebook.com/${API_VER}/${wabaId}/message_templates?fields=name,status,category,language&limit=200`;
  while (url) {
    const res = await axios.get(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    const data = res.data;
    if (data.data) all = all.concat(data.data);
    url = data.paging && data.paging.next ? data.paging.next : null;
  }
  return all;
}

async function main() {
  const args = parseArgs();
  const company = await resolveCompany(args.company || COMPANY_ID);
  if (!company) { console.log('SYNC_SKIP company_not_found'); return; }
  const log = [`SYNC_COMPANY ${company.slug || company.id}${args.dry ? ' dry-run' : ''}`];

  const session = await getSession(company.id);
  if (!session) { log.push('SYNC_SKIP no META_CLOUD session'); console.log(log.join('\n')); return; }
  const accessToken = decryptField(session.metaAccessToken);
  const wabaId = session.metaWabaId || session.wabaId;
  const metaTpls = await fetchMetaTemplates(wabaId, accessToken);
  log.push(`META_FOUND ${metaTpls.length}`);

  const approved = metaTpls.filter(t => String(t.status).toUpperCase() === 'APPROVED');
  log.push(`META_APPROVED ${approved.length}`);

  let linked = 0, created = 0, skipped = 0, planned = 0;
  for (const t of approved) {
    const eventType = eventFromMetaName(t.name);
    if (!eventType) { skipped++; continue; }
    const existing = await prisma.whatsAppNotificationTemplate.findFirst({
      where: { companyId: company.id, eventType, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (existing) {
      if (!existing.metaTemplateName || existing.metaTemplateStatus !== 'APPROVED' || !existing.metaTemplateLanguage) {
        if (args.dry) {
          planned++;
          log.push(`PLAN_LINK ${eventType} -> ${t.name} (lang=${t.language || 'ar'})`);
          continue;
        }
        await prisma.whatsAppNotificationTemplate.update({
          where: { id: existing.id },
          data: {
            metaTemplateName: t.name,
            metaTemplateStatus: 'APPROVED',
            metaTemplateLanguage: t.language || 'ar',
            channel: existing.channel || 'AUTO'
          },
        });
        linked++;
        log.push(`LINKED ${eventType} -> ${t.name} (lang=${t.language || 'ar'})`);
      } else { skipped++; }
    } else {
      if (args.dry) {
        planned++;
        log.push(`PLAN_CREATE ${eventType} -> ${t.name} (lang=${t.language || 'ar'})`);
        continue;
      }
      await prisma.whatsAppNotificationTemplate.create({
        data: {
          companyId: company.id, eventType, channel: 'AUTO',
          metaTemplateName: t.name, metaTemplateStatus: 'APPROVED',
          metaTemplateLanguage: t.language || 'ar',
          language: t.language || 'ar', content: '', isActive: true,
          variables: JSON.stringify([]),
        },
      });
      created++;
      log.push(`CREATED ${eventType} -> ${t.name} (lang=${t.language || 'ar'})`);
    }
  }
  log.push(`DONE linked=${linked} created=${created} planned=${planned} skipped=${skipped}`);
  console.log(log.join('\n'));
}

main().then(() => process.exit(0)).catch(e => { console.error('SYNC_ERROR', e.message); process.exit(1); });
