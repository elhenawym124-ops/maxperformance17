'use strict';

/**
 * 🔄 Exchange Service (خدمة إدارة الاستبدال)
 *
 * القواعد الجوهرية:
 * 1. فصل الحالات: الأوردر الأصلي يظل بحالته الحقيقية (DELIVERED) ولا يتحول لـ EXCHANGED.
 * 2. الاستبدال كيان مرتبط: يتم تمثيل الاستبدال عبر صف في return_requests + سجلات التدقيق.
 * 3. حارس التسليم: منع فتح استبدال لأوردر غير متسلّم إلا بطلب صريح مع تسجيل السبب.
 * 4. ربط السلسلة: ربط الطلب الأصلي والطلب الجديد في metadata و activity_logs.
 */

const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('./orderEventLogger');
const exchangeChainGuard = require('./exchangeChainGuard');
const { findDefaultTurboCarrier } = require('./turbo/turboAccounts');

function parseMetadata(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function readAdminNotes(raw) {
  if (!raw) return { parsed: {}, isObject: false, raw: null };
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { parsed: { ...raw }, isObject: true, raw: null };
  }
  const text = String(raw);
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { parsed: { ...parsed }, isObject: true, raw: text };
    }
  } catch (_) {
    // Plain text admin notes are preserved verbatim.
  }
  return { parsed: {}, isObject: false, raw: text };
}

/**
 * التحقق من أهلية الطلب الأصلي للاستبدال
 *
 * @param {object} params
 * @param {object} params.originalOrder - كائن الطلب الأصلي من قاعدة البيانات
 * @param {boolean} [params.allowUndeliveredOverride=false] - تصريح التجاوز للأوردرات غير المتسلمة
 * @param {string} [params.exchangeReason=null] - سبب الاستبدال / التجاوز
 * @returns {{allowed: boolean, code: string|null, message: string|null, isDelivered: boolean, hasOverride: boolean}}
 */
function validateExchangeEligibility({
  originalOrder,
  allowUndeliveredOverride = false,
  exchangeReason = null
} = {}) {
  if (!originalOrder) {
    return {
      allowed: false,
      code: 'ORIGINAL_ORDER_REQUIRED',
      message: 'طلب الاستبدال يتطلب تحديد الطلب الأصلي',
      isDelivered: false,
      hasOverride: false
    };
  }

  const origStatusUpper = String(originalOrder.status || '').toUpperCase();
  const origTurboUpper = String(originalOrder.turboShipmentStatus || '').toUpperCase();
  const isDelivered =
    origStatusUpper === 'DELIVERED' ||
    origTurboUpper === 'DELIVERED' ||
    origTurboUpper === 'REMITTED';

  const hasOverride =
    allowUndeliveredOverride === true &&
    Boolean(exchangeReason && String(exchangeReason).trim().length > 0);

  if (!isDelivered && !hasOverride) {
    return {
      allowed: false,
      code: 'ORIGINAL_ORDER_NOT_DELIVERED',
      message: `لا يمكن إنشاء طلب استبدال لأوردر لم يتم تسليمه بعد (حالة الطلب: ${origStatusUpper || 'غير معروفة'}). يجب أن يكون الطلب الأصلي مسلماً للعميل أولاً.`,
      isDelivered: false,
      hasOverride: false
    };
  }

  return {
    allowed: true,
    code: null,
    message: null,
    isDelivered,
    hasOverride,
    overrideReason: hasOverride ? String(exchangeReason).trim() : null
  };
}

async function resolveDefaultShippingCompanyId(prisma, companyId) {
  if (!prisma?.shippingCompany?.findFirst || !companyId) return null;
  try {
    const turbo = await findDefaultTurboCarrier(prisma, companyId, {
      where: {
        companyId,
        isActive: true,
        OR: [{ providerKey: 'TURBO' }, { slug: 'turbo' }]
      },
      select: { id: true }
    });
    if (turbo?.id) return turbo.id;

    const anyActive = await prisma.shippingCompany.findFirst({
      where: { companyId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true }
    });
    return anyActive?.id || null;
  } catch (_) {
    return null;
  }
}

/**
 * ضمان وجود تصنيف نوع الاستبدال ("استبدال") في جدول return_types للشركة
 * مرتبطاً بشركة الشحن (ليظهر في إعدادات المرتجع وقوائم التفاصيل)
 * وإرجاع كائن ReturnType لربطه بكل طلب استبدال في return_requests
 */
async function ensureExchangeReturnType(prisma, companyId) {
  if (!prisma?.returnType || !companyId) return null;

  try {
    const targetShippingCompanyId = await resolveDefaultShippingCompanyId(prisma, companyId);

    const existing = await prisma.returnType.findFirst({
      where: {
        companyId,
        OR: [
          { code: 'EXCHANGE' },
          { name: 'استبدال' }
        ]
      },
      orderBy: { shippingCompanyId: 'asc' }
    });

    if (existing) {
      if (!existing.isActive || (!existing.shippingCompanyId && targetShippingCompanyId)) {
        return await prisma.returnType.update({
          where: { id: existing.id },
          data: {
            isActive: true,
            ...(!existing.shippingCompanyId && targetShippingCompanyId
              ? { shippingCompanyId: targetShippingCompanyId }
              : {}),
            updatedAt: new Date()
          }
        }).catch(() => existing);
      }
      return existing;
    }

    try {
      return await prisma.returnType.create({
        data: {
          companyId,
          shippingCompanyId: targetShippingCompanyId,
          name: 'استبدال',
          code: 'EXCHANGE',
          costModel: 'NONE',
          isActive: true
        }
      });
    } catch (createErr) {
      if (createErr?.code === 'P2002') {
        return await prisma.returnType.findFirst({
          where: { companyId, OR: [{ code: 'EXCHANGE' }, { name: 'استبدال' }] }
        });
      }
      // Fallback to CUSTOM if DB enum hasn't been migrated yet
      return await prisma.returnType.create({
        data: {
          companyId,
          shippingCompanyId: targetShippingCompanyId,
          name: 'استبدال',
          code: 'CUSTOM',
          costModel: 'NONE',
          isActive: true
        }
      }).catch(() => null);
    }
  } catch (err) {
    console.warn('⚠️ [EXCHANGE-SERVICE] Failed to ensure EXCHANGE returnType:', err.message);
    return null;
  }
}

/**
 * تسجيل كيان الاستبدال في return_requests و activityLog
 * مع الإبقاء على حالة الطلب الأصلي (DELIVERED) دون تحويلها لـ EXCHANGED
 *
 * @param {object} params
 * @param {object} params.prisma - عميل Prisma
 * @param {string} params.companyId - معرّف الشركة
 * @param {string} [params.originalOrderId] - معرّف الطلب الأصلي
 * @param {string} [params.originalOrderNumber] - رقم الطلب الأصلي
 * @param {object} [params.originalOrder] - كائن الطلب الأصلي إن وجد
 * @param {object} params.newOrder - كائن الطلب الجديد (البديل)
 * @param {object} [params.user] - المستخدم المنشئ
 * @param {string} [params.exchangeReason] - سبب الاستبدال
 * @param {boolean} [params.allowUndeliveredOverride=false] - هل تم بتجاوز للأصل غير المتسلّم
 * @returns {Promise<object>} تفاصيل الاستبدال المسجلة
 */
async function recordExchangeEntity({
  prisma,
  companyId,
  originalOrderId = null,
  originalOrderNumber = null,
  originalOrder = null,
  newOrder,
  user = null,
  exchangeReason = null,
  allowUndeliveredOverride = false
}) {
  if (!prisma) {
    throw new Error('Prisma client is required for recordExchangeEntity');
  }
  if (!companyId || !newOrder) {
    throw new Error('companyId and newOrder are required for recordExchangeEntity');
  }

  // 1. جلب بيانات الطلب الأصلي إن لم تُمرر
  let targetOrder = originalOrder;
  if (!targetOrder && (originalOrderId || originalOrderNumber)) {
    targetOrder = await prisma.order.findFirst({
      where: {
        companyId,
        OR: [
          ...(originalOrderId ? [{ id: originalOrderId }] : []),
          ...(originalOrderNumber ? [{ orderNumber: originalOrderNumber }] : [])
        ]
      },
      select: {
        id: true,
        orderNumber: true,
        customerId: true,
        status: true,
        turboShipmentStatus: true,
        metadata: true,
        companyId: true
      }
    });
  }

  if (!targetOrder) {
    console.warn(`⚠️ [EXCHANGE-SERVICE] Original order not found for ${originalOrderNumber || originalOrderId}`);
    return null;
  }

  const userId = user?.id || null;
  const userName = user
    ? (`${user.firstName || ''} ${user.lastName || ''}`.trim() || user.name || user.email || 'System')
    : 'System';

  // 2. ضمان وجود تصنيف "استبدال" في return_types وربطه بصف return_requests
  const exchangeReturnType = await ensureExchangeReturnType(prisma, companyId);

  let returnRequest = await prisma.returnRequest.findFirst({
    where: {
      companyId,
      orderId: targetOrder.id
    }
  });

  const exchangeNotesPayload = {
    type: 'exchange',
    originalOrderId: targetOrder.id,
    originalOrderNumber: targetOrder.orderNumber,
    newOrderId: newOrder.id,
    newOrderNumber: newOrder.orderNumber,
    reason: exchangeReason || 'طلب استبدال',
    allowUndeliveredOverride: Boolean(allowUndeliveredOverride),
    recordedAt: new Date().toISOString()
  };
  const exchangeCustomerNote = `طلب استبدال بالطلب #${newOrder.orderNumber}`;

  if (returnRequest) {
    const adminNotes = readAdminNotes(returnRequest.adminNotes);
    // Only system-created exchange rows may be reclassified/linked as EXCHANGE.
    // A real return request keeps its financial decision and existing notes intact.
    const isExchangeRow = Boolean(
      (adminNotes.isObject && adminNotes.parsed.type === 'exchange') ||
      (exchangeReturnType?.id &&
        returnRequest.returnTypeId === exchangeReturnType.id &&
        !returnRequest.reasonId &&
        !returnRequest.responsibleParty)
    );

    if (isExchangeRow) {
      returnRequest = await prisma.returnRequest.update({
        where: { id: returnRequest.id },
        data: {
          ...(exchangeReturnType?.id ? { returnTypeId: exchangeReturnType.id } : {}),
          ...(exchangeReturnType?.shippingCompanyId && !returnRequest.shippingCompanyId
            ? { shippingCompanyId: exchangeReturnType.shippingCompanyId }
            : {}),
          adminNotes: JSON.stringify({
            ...adminNotes.parsed,
            ...(adminNotes.isObject ? {} : adminNotes.raw ? { previousNotes: adminNotes.raw } : {}),
            ...exchangeNotesPayload
          }),
          customerNotes: exchangeCustomerNote,
          ...(returnRequest.isReviewed
            ? {}
            : {
                isReviewed: true,
                reviewedAt: new Date(),
                ...(userId ? { reviewedBy: userId } : {})
              }),
          updatedAt: new Date()
        }
      });
    } else {
      // Preserve the existing return classification, carrier, status and notes.
      // Record the exchange link in adminNotes without marking the row as an exchange.
      const exchangeLinkLine = `طلب استبدال مرتبط #${newOrder.orderNumber}${
        exchangeReason ? ` - السبب: ${exchangeReason}` : ''
      }`;
      let nextAdminNotes;
      if (adminNotes.isObject) {
        nextAdminNotes = JSON.stringify({
          ...adminNotes.parsed,
          exchangeLink: {
            ...exchangeNotesPayload,
            type: undefined
          }
        });
      } else if (adminNotes.raw) {
        nextAdminNotes = adminNotes.raw.includes(newOrder.orderNumber)
          ? adminNotes.raw
          : `${adminNotes.raw}\n---\n${exchangeLinkLine}`;
      } else {
        nextAdminNotes = exchangeLinkLine;
      }

      returnRequest = await prisma.returnRequest.update({
        where: { id: returnRequest.id },
        data: {
          adminNotes: nextAdminNotes,
          updatedAt: new Date()
        }
      });
    }
  } else {
    returnRequest = await prisma.returnRequest.create({
      data: {
        companyId,
        orderId: targetOrder.id,
        customerId: targetOrder.customerId,
        ...(exchangeReturnType?.id ? { returnTypeId: exchangeReturnType.id } : {}),
        ...(exchangeReturnType?.shippingCompanyId ? { shippingCompanyId: exchangeReturnType.shippingCompanyId } : {}),
        status: 'APPROVED',
        isReviewed: true,
        reviewedAt: new Date(),
        ...(userId ? { reviewedBy: userId } : {}),
        adminNotes: JSON.stringify(exchangeNotesPayload),
        customerNotes: exchangeCustomerNote
      }
    });
  }

  // 3. كتابة حدث في return_activity_logs
  try {
    await prisma.returnActivityLog.create({
      data: {
        returnRequestId: returnRequest.id,
        userId: userId,
        action: 'EXCHANGE_CREATED',
        details: JSON.stringify({
          originalOrderId: targetOrder.id,
          originalOrderNumber: targetOrder.orderNumber,
          newOrderId: newOrder.id,
          newOrderNumber: newOrder.orderNumber,
          reason: exchangeReason || 'طلب استبدال'
        })
      }
    });
  } catch (logErr) {
    console.warn('⚠️ [EXCHANGE-SERVICE] Failed to create returnActivityLog:', logErr.message);
  }

  // 4. كتابة صف في OrderStatusHistory على الطلب الأصلي يوثق الاستبدال دون تغيير حالته
  try {
    await prisma.orderStatusHistory.create({
      data: {
        orderId: targetOrder.id,
        status: targetOrder.status,
        oldStatus: targetOrder.status,
        changedBy: userId,
        userName: userName,
        reason: `تم إنشاء طلب استبدال #${newOrder.orderNumber} (الطلب الأصلي محتفظ بحالته ${targetOrder.status})`
      }
    });
  } catch (historyErr) {
    console.warn('⚠️ [EXCHANGE-SERVICE] Failed to create statusHistory entry:', historyErr.message);
  }

  // 5. كتابة أحداث في activity_logs للطلب الأصلي والطلب الجديد
  try {
    await logOrderEvent({
      prisma,
      companyId,
      orderId: targetOrder.id,
      orderNumber: targetOrder.orderNumber,
      action: ORDER_EVENT_ACTIONS.ORDER_UPDATED,
      userId: userId,
      userName: userName,
      description: `تم تسجيل استبدال الطلب بالطلب الجديد #${newOrder.orderNumber}`,
      metadata: {
        event: 'exchange_registered',
        type: 'exchange',
        originalOrderId: targetOrder.id,
        originalOrderNumber: targetOrder.orderNumber,
        newOrderId: newOrder.id,
        newOrderNumber: newOrder.orderNumber,
        returnRequestId: returnRequest.id,
        exchangeReason
      }
    });

    await logOrderEvent({
      prisma,
      companyId,
      orderId: newOrder.id,
      orderNumber: newOrder.orderNumber,
      action: ORDER_EVENT_ACTIONS.ORDER_CREATED,
      userId: userId,
      userName: userName,
      description: `تم إنشاء طلب استبدال كبديل للطلب الأصلي #${targetOrder.orderNumber}`,
      metadata: {
        event: 'exchange_order_created',
        type: 'exchange',
        originalOrderId: targetOrder.id,
        originalOrderNumber: targetOrder.orderNumber,
        returnRequestId: returnRequest.id
      }
    });
  } catch (eventErr) {
    console.warn('⚠️ [EXCHANGE-SERVICE] Failed to log order events:', eventErr.message);
  }

  // 6. تحديث metadata الطلب الأصلي ببيانات الاستبدال
  try {
    const origMeta = parseMetadata(targetOrder.metadata);
    origMeta.exchangeInfo = {
      isExchanged: true,
      replacementOrderId: newOrder.id,
      replacementOrderNumber: newOrder.orderNumber,
      returnRequestId: returnRequest.id,
      exchangedAt: new Date().toISOString()
    };

    await prisma.order.update({
      where: { id: targetOrder.id },
      data: {
        metadata: JSON.stringify(origMeta),
        updatedAt: new Date()
      }
    });
  } catch (metaErr) {
    console.warn('⚠️ [EXCHANGE-SERVICE] Failed to update original order metadata:', metaErr.message);
  }

  return {
    success: true,
    returnRequestId: returnRequest.id,
    originalOrderId: targetOrder.id,
    originalOrderNumber: targetOrder.orderNumber,
    newOrderId: newOrder.id,
    newOrderNumber: newOrder.orderNumber
  };
}

module.exports = {
  validateExchangeEligibility,
  ensureExchangeReturnType,
  recordExchangeEntity,
  // Re-export chain guard methods for consolidated usage
  ...exchangeChainGuard
};
