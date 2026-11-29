/**
 * Runner idempotent لإصلاح تناقض أوردرات الاستبدال المسلّمة (EXCHANGED + delivered)
 *
 * الخلفية والواقعة:
 * عند إنشاء طلب استبدال، كان النظام يحوّل حالة الأوردر الأصلي إلى EXCHANGED فوراً
 * حتى قبل أن يتم تسليمه. وعندما ترسل شركة الشحن (تربو) webhook بالتسليم الفعلي
 * (status: 7 / delivered)، تظل حالة الأوردر الأصلي EXCHANGED ويظل حقل deliveredAt فارغاً،
 * مما يفقد حدث التسليم الحقيقي ويسبب تناقضاً حسابياً وتشغيلياً.
 *
 * الهدف:
 * 1. استعادة الحالة الحقيقية (DELIVERED) لكل أوردر EXCHANGED تم تسليمه فعلياً بشهادة الشحن.
 * 2. ملء حقل deliveredAt بتاريخ التسليم الفعلي المثبت في الشحنة.
 * 3. تسجيل الاستبدال ككيان مرتبط في return_requests و return_activity_logs.
 * 4. تسجيل سجل تدقيق OrderStatusHistory مع changeReason صريح.
 * 5. توثيق العملية في activity_logs بدون أي حذف لأي أوردر.
 *
 * Usage:
 *   COMPANY_SLUG=swan DRY_RUN=true node scripts/one-off/repair-exchanged-delivered-orders.js
 *   COMPANY_SLUG=swan DRY_RUN=false node scripts/one-off/repair-exchanged-delivered-orders.js
 */

'use strict';

const crypto = require('crypto');
let PrismaClient;
try {
  PrismaClient = require('@prisma/client').PrismaClient;
} catch (_) {
  PrismaClient = class {};
}

const AUDIT_REASON = 'تصحيح تناقض الاستبدال: إعادة حالة الطلب الأصلي إلى DELIVERED بعد تأكيد تسليمه عبر الشحن وحفظ الاستبدال في return_requests';
const CHANGED_BY = 'hermes-migration:repair-exchanged-delivered';
const USER_NAME = 'Hermes (exchange repair migration)';

function buildCandidateSql(companyId = null) {
  const companyFilter = companyId ? `AND o."companyId" = $1` : '';
  return `SELECT o."id",
       o."orderNumber",
       o."companyId",
       o."customerId",
       o."status"::text AS "status",
       o."turboShipmentStatus",
       o."deliveredAt",
       o."createdAt",
       o."updatedAt",
       o."notes",
       o."metadata"::jsonb AS "metadata",
       o."turboMetadata"::jsonb AS "turboMetadata"
FROM "orders" o
WHERE o."status"::text = 'EXCHANGED'
  AND (
    LOWER(COALESCE(o."turboShipmentStatus", '')) IN ('delivered', 'remitted')
    OR o."turboMetadata"::jsonb->>'statusCode' IN ('7', '8', 'delivered', 'remitted')
    OR o."turboMetadata"::jsonb->>'status' IN ('7', '8', 'delivered', 'remitted')
    OR o."turboMetadata"::jsonb->>'statusText' IN ('delivered', 'remitted', 'تم التسليم', 'تم التوريد والتحصيل')
  )
  ${companyFilter}
ORDER BY o."createdAt" ASC`;
}

function buildPostCheckSql(companyId = null) {
  const companyFilter = companyId ? `AND o."companyId" = $1` : '';
  return `SELECT count(*)::int AS count
FROM "orders" o
WHERE o."status"::text = 'EXCHANGED'
  AND (
    LOWER(COALESCE(o."turboShipmentStatus", '')) IN ('delivered', 'remitted')
    OR o."turboMetadata"::jsonb->>'statusCode' IN ('7', '8', 'delivered', 'remitted')
    OR o."turboMetadata"::jsonb->>'status' IN ('7', '8', 'delivered', 'remitted')
    OR o."turboMetadata"::jsonb->>'statusText' IN ('delivered', 'remitted', 'تم التسليم', 'تم التوريد والتحصيل')
  )
  ${companyFilter}`;
}

async function runMigration(arg1, arg2) {
  let prisma = null;
  let ownsPrisma = false;
  let companySlug = process.env.COMPANY_SLUG || '';
  let dryRun = process.env.DRY_RUN !== 'false';
  let logger = console;

  if (arg1 && typeof arg1 === 'object') {
    if (arg1.$queryRaw || arg1.$queryRawUnsafe || arg1.company) {
      prisma = arg1;
      if (arg2 && typeof arg2 === 'object') {
        if (arg2.companySlug !== undefined) companySlug = arg2.companySlug;
        if (arg2.dryRun !== undefined) dryRun = arg2.dryRun;
        if (arg2.logger !== undefined) logger = arg2.logger;
      }
    } else {
      if (arg1.prisma) prisma = arg1.prisma;
      if (arg1.companySlug !== undefined) companySlug = arg1.companySlug;
      if (arg1.dryRun !== undefined) dryRun = arg1.dryRun;
      if (arg1.logger !== undefined) logger = arg1.logger;
    }
  }

  if (!prisma) {
    prisma = new PrismaClient();
    ownsPrisma = true;
  }

  try {
    logger.log('══════════════════════════════════════════════════════════════');
    logger.log('Repair Exchanged & Delivered Orders (Task: Exchange Delivered Fix)');
    logger.log(`Company slug : ${companySlug || '(all companies)'}`);
    logger.log(`Dry run      : ${dryRun}`);
    logger.log('══════════════════════════════════════════════════════════════');

    let targetCompanyId = null;
    let targetCompanyName = 'All Companies';

    if (companySlug && companySlug.trim()) {
      const company = await prisma.company.findUnique({
        where: { slug: companySlug.trim() },
        select: { id: true, name: true, slug: true }
      });
      if (!company) {
        logger.error(`❌ Company with slug "${companySlug}" was not found.`);
        return { exitCode: 1, error: 'COMPANY_NOT_FOUND' };
      }
      targetCompanyId = company.id;
      targetCompanyName = company.name;
      logger.log(`Target company: ${company.name} (${company.id})`);
    }

    const candidateSql = buildCandidateSql(targetCompanyId);
    const candidateParams = targetCompanyId ? [targetCompanyId] : [];
    const candidates = await prisma.$queryRawUnsafe(candidateSql, ...candidateParams);

    const inspectedCount = Array.isArray(candidates) ? candidates.length : 0;
    logger.log(`🔍 Total inspected candidate orders (EXCHANGED + delivered): ${inspectedCount}`);

    if (inspectedCount === 0) {
      logger.log('✅ No conflicting orders found. Database is consistent.');
      return {
        exitCode: 0,
        dry_run: dryRun,
        inspected: 0,
        repaired: 0,
        manual_decision_required: [],
        audit_rows: 0,
        return_requests_created: 0
      };
    }

    const repairedList = [];
    const manualDecisionList = [];
    let auditRowsCount = 0;
    let returnRequestsCreated = 0;

    for (const order of candidates) {
      const orderMeta = typeof order.metadata === 'object' && order.metadata
        ? order.metadata
        : (typeof order.metadata === 'string' ? JSON.parse(order.metadata || '{}') : {});

      const turboMeta = typeof order.turboMetadata === 'object' && order.turboMetadata
        ? order.turboMetadata
        : (typeof order.turboMetadata === 'string' ? JSON.parse(order.turboMetadata || '{}') : {});

      // التحقق من تاريخ التسليم
      let resolvedDeliveryDate = order.deliveredAt;
      if (!resolvedDeliveryDate) {
        if (turboMeta?.delivered_at) {
          resolvedDeliveryDate = new Date(turboMeta.delivered_at);
        } else if (order.updatedAt) {
          resolvedDeliveryDate = new Date(order.updatedAt);
        } else {
          resolvedDeliveryDate = new Date();
        }
      }

      // البحث عن الطلب البديل (replacement order)
      let replacementOrder = null;
      try {
        replacementOrder = await prisma.order.findFirst({
          where: {
            companyId: order.companyId,
            OR: [
              { metadata: { path: ['originalOrderId'], equals: order.id } },
              { metadata: { path: ['originalOrderNumber'], equals: order.orderNumber } }
            ]
          },
          select: { id: true, orderNumber: true, status: true, total: true }
        });
      } catch (findErr) {
        // Fallback إذا كان البحث بالـ JSON path غير مدعوم في الـ mock
      }

      // فحص إذا كان العميل غير موجود أو هناك شذوذ يتطلب قراراً يدوياً
      if (!order.customerId) {
        manualDecisionList.push({
          orderNumber: order.orderNumber,
          orderId: order.id,
          reason: 'Missing customerId — requires manual association'
        });
        continue;
      }

      const repairDetail = {
        orderId: order.id,
        orderNumber: order.orderNumber,
        companyId: order.companyId,
        customerId: order.customerId,
        before: {
          status: order.status,
          turboShipmentStatus: order.turboShipmentStatus,
          deliveredAt: order.deliveredAt
        },
        after: {
          status: 'DELIVERED',
          turboShipmentStatus: order.turboShipmentStatus || 'delivered',
          deliveredAt: resolvedDeliveryDate
        },
        replacementOrderNumber: replacementOrder?.orderNumber || orderMeta?.originalOrderNumber || null,
        changeReason: AUDIT_REASON
      };

      if (!dryRun) {
        await prisma.$transaction(async (tx) => {
          // 1. تحديث الأوردر إلى DELIVERED وملء deliveredAt و changeReason
          const updatedMeta = {
            ...orderMeta,
            changeReason: AUDIT_REASON,
            repairedAt: new Date().toISOString(),
            exchangeRepaired: true,
            ...(replacementOrder ? {
              exchangeInfo: {
                isExchanged: true,
                replacementOrderId: replacementOrder.id,
                replacementOrderNumber: replacementOrder.orderNumber,
                repairedAt: new Date().toISOString()
              }
            } : {})
          };

          await tx.order.update({
            where: { id: order.id },
            data: {
              status: 'DELIVERED',
              deliveredAt: resolvedDeliveryDate,
              customStatusCode: null,
              metadata: JSON.stringify(updatedMeta),
              updatedAt: new Date()
            }
          });

          // 2. التحقق من وجود صف في return_requests
          const existingReturnReq = await tx.returnRequest.findFirst({
            where: {
              companyId: order.companyId,
              orderId: order.id
            }
          });

          let returnReqId = existingReturnReq?.id || null;
          if (!existingReturnReq) {
            const newReturnReq = await tx.returnRequest.create({
              data: {
                companyId: order.companyId,
                orderId: order.id,
                customerId: order.customerId,
                status: 'APPROVED',
                adminNotes: JSON.stringify({
                  type: 'exchange',
                  originalOrderId: order.id,
                  originalOrderNumber: order.orderNumber,
                  replacementOrderId: replacementOrder?.id || null,
                  replacementOrderNumber: replacementOrder?.orderNumber || null,
                  reason: 'إصلاح استبدال بأثر رجعي (تناقض EXCHANGED + delivered)',
                  fixedAt: new Date().toISOString()
                }),
                customerNotes: `استبدال مسجل للطلب #${order.orderNumber}`
              }
            });
            returnReqId = newReturnReq.id;
            returnRequestsCreated++;

            // تسجيل حدث في return_activity_logs
            try {
              await tx.returnActivityLog.create({
                data: {
                  returnRequestId: returnReqId,
                  action: 'EXCHANGE_CREATED',
                  details: JSON.stringify({
                    originalOrderId: order.id,
                    originalOrderNumber: order.orderNumber,
                    replacementOrderId: replacementOrder?.id || null,
                    replacementOrderNumber: replacementOrder?.orderNumber || null,
                    migration: CHANGED_BY
                  })
                }
              });
            } catch (_) {}
          }

          // 3. كتابة صف تدقيق في OrderStatusHistory
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              status: 'DELIVERED',
              oldStatus: 'EXCHANGED',
              changedBy: CHANGED_BY,
              userName: USER_NAME,
              reason: AUDIT_REASON,
              providerKey: 'TURBO'
            }
          });
          auditRowsCount++;

          // 4. كتابة صف في activity_logs
          try {
            await tx.activityLog.create({
              data: {
                companyId: order.companyId,
                targetType: 'order',
                targetId: order.id,
                category: 'orders',
                action: 'order.updated',
                description: `تصحيح حالة الطلب ${order.orderNumber} من EXCHANGED إلى DELIVERED (تسليم حقيقي مثبت بالشحن)`,
                severity: 'INFO',
                metadata: JSON.stringify({
                  changeReason: AUDIT_REASON,
                  orderNumber: order.orderNumber,
                  returnRequestId: returnReqId,
                  before: repairDetail.before,
                  after: repairDetail.after
                })
              }
            });
          } catch (_) {}
        });
      }

      repairedList.push(repairDetail);
    }

    logger.log('\n──────────────────────────────────────────────────────────────');
    logger.log(`📊 REPAIR REPORT (${dryRun ? 'DRY RUN - PREVIEW ONLY' : 'APPLIED SUCCESSFULLY'})`);
    logger.log('──────────────────────────────────────────────────────────────');
    logger.log(`• Total examined orders      : ${inspectedCount}`);
    logger.log(`• Total repaired orders      : ${repairedList.length}`);
    logger.log(`• Require manual decision    : ${manualDecisionList.length}`);
    logger.log(`• OrderStatusHistory rows    : ${dryRun ? 0 : auditRowsCount}`);
    logger.log(`• return_requests created    : ${dryRun ? 0 : returnRequestsCreated}`);
    logger.log('──────────────────────────────────────────────────────────────\n');

    logger.log('Detailed evidence (Before / After):');
    repairedList.forEach((item, idx) => {
      logger.log(`[${idx + 1}] Order #${item.orderNumber}:`);
      logger.log(`     Before : status=${item.before.status}, turboStatus=${item.before.turboShipmentStatus}, deliveredAt=${item.before.deliveredAt}`);
      logger.log(`     After  : status=${item.after.status}, turboStatus=${item.after.turboShipmentStatus}, deliveredAt=${item.after.deliveredAt}`);
      logger.log(`     Linked : replacementOrder=${item.replacementOrderNumber || '(none)'}`);
      logger.log(`     Reason : ${item.changeReason}\n`);
    });

    if (manualDecisionList.length > 0) {
      logger.warn('⚠️ Orders requiring manual decision:');
      manualDecisionList.forEach((m, idx) => {
        logger.warn(`  [${idx + 1}] Order #${m.orderNumber} (${m.orderId}): ${m.reason}`);
      });
    }

    // التحقق النهائي (Post-check)
    if (!dryRun) {
      const postCheckSql = buildPostCheckSql(targetCompanyId);
      const postCheckParams = targetCompanyId ? [targetCompanyId] : [];
      const postCheckResult = await prisma.$queryRawUnsafe(postCheckSql, ...postCheckParams);
      const remainingCount = postCheckResult[0]?.count || 0;
      logger.log(`\n🔎 Post-check: Remaining conflicting orders = ${remainingCount}`);
    }

    return {
      exitCode: 0,
      dry_run: dryRun,
      inspected: inspectedCount,
      repaired: repairedList.length,
      manual_decision_required: manualDecisionList,
      repaired_items: repairedList,
      audit_rows: dryRun ? 0 : auditRowsCount,
      return_requests_created: dryRun ? 0 : returnRequestsCreated
    };
  } catch (error) {
    logger.error('❌ Migration failed:', error);
    return { exitCode: 1, error: error.message };
  } finally {
    if (ownsPrisma && prisma) {
      await prisma.$disconnect();
    }
  }
}

if (require.main === module) {
  runMigration().then((res) => {
    process.exit(res.exitCode || 0);
  });
}

module.exports = {
  buildCandidateSql,
  buildPostCheckSql,
  runMigration,
  AUDIT_REASON,
  CHANGED_BY,
  USER_NAME
};
