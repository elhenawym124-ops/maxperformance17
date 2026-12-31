/**
 * @module agentCategoryService
 * @description Single source of truth mapping every agent role (roles.manifest.yaml)
 * to its marketplace category. Explicit map replaces the old regex inference —
 * every role gets a deliberate category, unknown roles fall back to 'executive'.
 * Consumed by the marketplace catalog, the agent list APIs, and the team sidebar.
 */

const ROLE_CATEGORY = {
  SUPER_ORCHESTRATOR: 'executive',
  EXECUTIVE_ASSISTANT: 'executive',
  BROWSER_COPILOT: 'executive',
  STORE_MANAGER: 'executive',
  CEO: 'executive',
  MANAGER_CEO: 'executive',

  SALES: 'sales',
  SALES_REP: 'sales',
  SAS_SALES: 'sales',
  SMART_SELLER: 'sales',
  FACEBOOK_SALES_SUPPORT: 'sales',

  SUPPORT: 'support',

  ORDER: 'operations',
  ORDER_CONFIRMATION: 'operations',
  VOICE_ORDER_CONFIRMATION: 'operations',
  SHIPPING: 'operations',
  INVENTORY: 'operations',
  PRODUCT_CREATOR: 'operations',
  CHANNEL_LISTER: 'operations',
  STOCK_TARGET_MONITOR: 'operations',

  MARKETING: 'marketing',
  MEDIA_BUYER: 'marketing',
  COMPETITOR: 'marketing',
  STORE_DESIGNER: 'marketing',

  AOV_SPECIALIST: 'growth',
  AOV_ANALYST: 'growth',
  AOV_EXECUTOR: 'growth',
  AOV_AUDITOR: 'growth',

  MEDICAL_CENTER: 'healthcare',
  MEDICAL_CENTER_MANAGER: 'healthcare',
  PHYSIOTHERAPY: 'healthcare',
  DENTAL: 'healthcare',
  AESTHETIC: 'healthcare',
  MEDICAL_LAB: 'healthcare',
  MENTAL_HEALTH: 'healthcare',

  EDUCATION_CENTER: 'education',
  ACADEMY_GRADER: 'education',
  COURSE_COACH: 'education',

  HOTEL: 'hospitality',

  HR_ASSISTANT: 'hr',
};

const CATEGORY_LABELS = {
  executive: 'الإدارة التنفيذية',
  sales: 'المبيعات',
  support: 'خدمة العملاء',
  operations: 'الطلبات والشحن والمخزون',
  marketing: 'التسويق والإعلانات',
  growth: 'النمو ورفع AOV',
  healthcare: 'القطاع الطبي والتجميل',
  education: 'التعليم والأكاديميات',
  hospitality: 'الفنادق والضيافة',
  hr: 'الموارد البشرية',
};

const CATEGORY_IDS = Object.keys(CATEGORY_LABELS);

function getCategoryForRole(role) {
  return ROLE_CATEGORY[String(role || '').toUpperCase()] || 'executive';
}

function getCategoryLabel(category) {
  return CATEGORY_LABELS[category] || CATEGORY_LABELS.executive;
}

module.exports = {
  ROLE_CATEGORY,
  CATEGORY_LABELS,
  CATEGORY_IDS,
  getCategoryForRole,
  getCategoryLabel,
};
