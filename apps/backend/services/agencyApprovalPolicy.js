/**
 * Per-action approval policy for the Agency workspace (`agencyData.settings.approvalModes`).
 *
 * Modes:
 *  - HUMAN            : Requires an explicit approval card in the dashboard before executing (default).
 *  - AUTO             : Executes immediately when requested by the manager in chat (audited).
 *  - AUTO_WITH_LIMITS : Executes immediately within `maxAmount` and/or `maxDailyCount`; falls back to HUMAN if exceeded.
 */
'use strict';

const APPROVAL_MODES = new Set(['HUMAN', 'AUTO', 'AUTO_WITH_LIMITS']);
const DEFAULT_AUTO_WITH_LIMITS_DAILY_COUNT = 5;

const AGENCY_APPROVAL_ACTION_DEFS = [
  {
    actionType: 'agency_client_create',
    labelAr: 'إضافة عميل جديد للوكالة',
    category: 'portfolio',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: true,
  },
  {
    actionType: 'agency_client_update',
    labelAr: 'تحديث بيانات ونموذج سعر العميل',
    category: 'portfolio',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: true,
  },
  {
    actionType: 'agency_client_link_company',
    labelAr: 'ربط أو تجهيز مساحة عمل للعميل',
    category: 'portfolio',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_client_restore',
    labelAr: 'استرجاع عميل مؤرشف للوكالة',
    category: 'portfolio',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_performance_record',
    labelAr: 'تسجيل أداء وإنفاق العميل',
    category: 'operations',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: true,
  },
  {
    actionType: 'agency_payment_record',
    labelAr: 'تسجيل دفعة مالية من عميل',
    category: 'financial',
    financialSensitive: true,
    defaultMode: 'HUMAN',
    supportsAmountLimit: true,
  },
  {
    actionType: 'agency_payment_reverse',
    labelAr: 'عكس أو إلغاء دفعة مالية مسجلة',
    category: 'financial',
    financialSensitive: true,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_client_ad_profile_update',
    labelAr: 'تحديث ملف إعلانات العميل',
    category: 'ads',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_create_client_ad_draft',
    labelAr: 'إنشاء مسودة إعلان للعميل',
    category: 'ads',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: true,
  },
  {
    actionType: 'agency_publish_client_ad',
    labelAr: 'نشر إعلان العميل',
    category: 'ads',
    financialSensitive: true,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_execute_client_ad_action',
    labelAr: 'تعديل حملة العميل (إيقاف / تفعيل / ميزانية)',
    category: 'ads',
    financialSensitive: true,
    defaultMode: 'HUMAN',
    supportsAmountLimit: true,
  },
  {
    actionType: 'agency_execute_pending_actions',
    labelAr: 'تنفيذ توصيات ملخص الحملات',
    category: 'ads',
    financialSensitive: true,
    defaultMode: 'HUMAN',
    supportsAmountLimit: true,
  },
  {
    actionType: 'agency_task_create',
    labelAr: 'جدولة نشاط أو مهمة للوكالة',
    category: 'operations',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_task_update',
    labelAr: 'تحديث حالة أو موعد نشاط بالوكالة',
    category: 'operations',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_partnership_request',
    labelAr: 'إرسال طلب شراكة وكالة لشركة عميل',
    category: 'portfolio',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_partnership_revoke',
    labelAr: 'سحب أو إلغاء شراكة وكالة',
    category: 'portfolio',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
  {
    actionType: 'agency_client_link_partnership',
    labelAr: 'ربط سجل العميل بالشراكة النشطة',
    category: 'portfolio',
    financialSensitive: false,
    defaultMode: 'HUMAN',
    supportsAmountLimit: false,
  },
];

const ACTION_DEF_MAP = new Map(AGENCY_APPROVAL_ACTION_DEFS.map((d) => [d.actionType, d]));

function clampNullableNumber(value, min, max, integer = false) {
  if (value === null || value === undefined || value === '') return null;
  const num = integer ? Number.parseInt(value, 10) : Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  const clamped = Math.min(max, Math.max(min, num));
  return integer ? clamped : Math.round(clamped * 100) / 100;
}

function normalizeRule(rawRule, def) {
  const src = rawRule && typeof rawRule === 'object' ? rawRule : {};
  const rawMode = String(src.mode || def.defaultMode || 'HUMAN').trim().toUpperCase();
  const mode = APPROVAL_MODES.has(rawMode) ? rawMode : 'HUMAN';

  if (mode !== 'AUTO_WITH_LIMITS') {
    return { mode, maxAmount: null, maxDailyCount: null };
  }

  const maxAmount = def.supportsAmountLimit ? clampNullableNumber(src.maxAmount, 1, 10_000_000, false) : null;
  let maxDailyCount = clampNullableNumber(src.maxDailyCount, 1, 500, true);
  if (maxAmount === null && maxDailyCount === null) {
    maxDailyCount = DEFAULT_AUTO_WITH_LIMITS_DAILY_COUNT;
  }
  return { mode, maxAmount, maxDailyCount };
}

function normalizeApprovalModes(rawModes) {
  const src = rawModes && typeof rawModes === 'object' && !Array.isArray(rawModes) ? rawModes : {};
  const out = {};
  for (const def of AGENCY_APPROVAL_ACTION_DEFS) {
    out[def.actionType] = normalizeRule(src[def.actionType], def);
  }
  return out;
}

function sanitizeApprovalModes(inputModes, previousModes) {
  const prev = normalizeApprovalModes(previousModes);
  if (!inputModes || typeof inputModes !== 'object' || Array.isArray(inputModes)) {
    return prev;
  }
  const out = {};
  for (const def of AGENCY_APPROVAL_ACTION_DEFS) {
    if (Object.prototype.hasOwnProperty.call(inputModes, def.actionType)) {
      out[def.actionType] = normalizeRule(inputModes[def.actionType], def);
    } else {
      out[def.actionType] = prev[def.actionType];
    }
  }
  return out;
}

module.exports = {
  APPROVAL_MODES,
  DEFAULT_AUTO_WITH_LIMITS_DAILY_COUNT,
  AGENCY_APPROVAL_ACTION_DEFS,
  ACTION_DEF_MAP,
  normalizeApprovalModes,
  sanitizeApprovalModes,
};
