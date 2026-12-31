const sharedDatabase = require('../services/sharedDatabase');
const permissionService = require('../services/permissionService');
const { logEducationEvent } = require('../services/educationAuditService');
const { isLegacyDefaultLabel, invalidateTeacherLabelCache } = require('../services/educationLabelService');
const { DEFAULT_EDUCATION_DISCOUNTS } = require('../utils/educationPricing');

const DEFAULT_EDUCATION_TABS = [
  {
    id: "dashboard",
    key: "/admin/education/dashboard",
    defaultLabelAr: "لوحة التحكم",
    defaultLabelEn: "Dashboard",
    labelAr: "لوحة التحكم",
    labelEn: "Dashboard",
    order: 0,
    visible: true,
    locked: false,
    iconName: "BarChart3"
  },
  {
    id: "subjects",
    key: "/admin/education/subjects",
    defaultLabelAr: "المواد",
    defaultLabelEn: "Subjects",
    labelAr: "المواد",
    labelEn: "Subjects",
    order: 1,
    visible: true,
    locked: false,
    iconName: "BookOpen"
  },
  {
    id: "packages",
    key: "/admin/education/packages",
    defaultLabelAr: "الباقات",
    defaultLabelEn: "Packages",
    labelAr: "الباقات",
    labelEn: "Packages",
    order: 2,
    visible: true,
    locked: false,
    iconName: "Gift"
  },
  {
    id: "groups",
    key: "/admin/education/groups",
    defaultLabelAr: "المجموعات",
    defaultLabelEn: "Groups",
    labelAr: "المجموعات",
    labelEn: "Groups",
    order: 2.5,
    visible: true,
    locked: false,
    iconName: "Users"
  },
  {
    id: "students",
    key: "/admin/education/students",
    defaultLabelAr: "الطلاب",
    defaultLabelEn: "Students",
    labelAr: "الطلاب",
    labelEn: "Students",
    order: 3,
    visible: true,
    locked: false,
    iconName: "Users"
  },
  {
    id: "teachers",
    key: "/admin/education/teachers",
    defaultLabelAr: "المدرسين",
    defaultLabelEn: "Teachers",
    labelAr: "المدرسين",
    labelEn: "Teachers",
    order: 4,
    visible: true,
    locked: false,
    iconName: "GraduationCap"
  },
  // teacher-schedule left the menu: the calendar week view with the teacher filter shows the same.
  {
    id: "exams",
    key: "/admin/education/exams",
    defaultLabelAr: "الامتحانات والشهادات",
    defaultLabelEn: "Exams & Certificates",
    labelAr: "الامتحانات والشهادات",
    labelEn: "Exams & Certificates",
    order: 5,
    visible: true,
    locked: false,
    iconName: "Award"
  },
  {
    id: "teacher-payments",
    key: "/admin/education/teacher-payments",
    defaultLabelAr: "مرتبات المدرسين",
    defaultLabelEn: "Teacher Payments",
    labelAr: "مرتبات المدرسين",
    labelEn: "Teacher Payments",
    order: 6,
    visible: true,
    locked: false,
    iconName: "DollarSign"
  },
  {
    id: "enrollments",
    key: "/admin/education/enrollments",
    defaultLabelAr: "الاشتراكات",
    defaultLabelEn: "Subscriptions",
    labelAr: "الاشتراكات",
    labelEn: "Subscriptions",
    order: 7,
    visible: true,
    locked: false,
    iconName: "Layers"
  },
  {
    id: "payments",
    key: "/admin/education/payments",
    defaultLabelAr: "المدفوعات",
    defaultLabelEn: "Payments",
    labelAr: "المدفوعات",
    labelEn: "Payments",
    order: 7.5,
    visible: true,
    locked: false,
    iconName: "CreditCard"
  },
  {
    id: "sessions",
    key: "/admin/education/sessions",
    defaultLabelAr: "الحصص",
    defaultLabelEn: "Sessions",
    labelAr: "الحصص",
    labelEn: "Sessions",
    order: 8,
    visible: true,
    locked: false,
    iconName: "Clock"
  },
  {
    id: "calendar",
    key: "/admin/education/calendar",
    defaultLabelAr: "التقويم",
    defaultLabelEn: "Calendar",
    labelAr: "التقويم",
    labelEn: "Calendar",
    order: 9,
    visible: true,
    locked: false,
    iconName: "CalendarDays"
  },
  {
    id: "confirmation",
    key: "/admin/education/confirmation",
    defaultLabelAr: "التأكيد والمتابعة",
    defaultLabelEn: "Confirmation & Follow-up",
    labelAr: "التأكيد والمتابعة",
    labelEn: "Confirmation & Follow-up",
    order: 9.2,
    visible: true,
    locked: false,
    iconName: "PhoneCall"
  },
  {
    id: "demo-day",
    key: "/admin/education/demo-day",
    defaultLabelAr: "الفعالية",
    defaultLabelEn: "Events",
    labelAr: "الفعالية",
    labelEn: "Events",
    order: 9.5,
    visible: false,
    locked: false,
    iconName: "Presentation"
  },
  {
    id: "coupons",
    key: "/admin/education/coupons",
    defaultLabelAr: "أكواد الخصم",
    defaultLabelEn: "Discount Codes",
    labelAr: "أكواد الخصم",
    labelEn: "Discount Codes",
    order: 9.6,
    visible: true,
    locked: false,
    iconName: "Tag"
  },
  {
    id: "partners",
    key: "/admin/education/partners",
    defaultLabelAr: "الشركاء",
    defaultLabelEn: "Partners",
    labelAr: "الشركاء",
    labelEn: "Partners",
    order: 9.65,
    visible: true,
    locked: false,
    iconName: "HeartHandshake"
  },
  {
    id: "branches",
    key: "/admin/education/branches",
    defaultLabelAr: "الفروع والقاعات",
    defaultLabelEn: "Branches & Rooms",
    labelAr: "الفروع والقاعات",
    labelEn: "Branches & Rooms",
    order: 9.7,
    visible: true,
    locked: false,
    iconName: "Building2"
  },
  // flows left the menu 2026-12-28: what it saves drives no message.
  {
    id: "funnel",
    key: "/admin/education/funnel",
    defaultLabelAr: "الرسائل التلقائية",
    defaultLabelEn: "Automatic Messages",
    labelAr: "الرسائل التلقائية",
    labelEn: "Automatic Messages",
    order: 10,
    visible: true,
    locked: false,
    iconName: "Megaphone"
  },
  {
    id: "reports",
    key: "/admin/education/reports",
    defaultLabelAr: "التقارير",
    defaultLabelEn: "Reports",
    labelAr: "التقارير",
    labelEn: "Reports",
    order: 10.5,
    visible: true,
    locked: false,
    iconName: "BarChart3"
  },
  {
    id: "settings",
    key: "/admin/education/settings",
    defaultLabelAr: "إعدادات النظام",
    defaultLabelEn: "Education Settings",
    labelAr: "إعدادات النظام",
    labelEn: "Education Settings",
    order: 11,
    visible: true,
    locked: true,
    iconName: "Settings"
  },
  {
    id: "logs",
    key: "/admin/education/logs",
    defaultLabelAr: "سجل النشاط",
    defaultLabelEn: "Activity Log",
    labelAr: "سجل النشاط",
    labelEn: "Activity Log",
    order: 12,
    visible: true,
    locked: false,
    iconName: "History"
  }
];

const sanitize = (str) => {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>?/gm, '').trim();
};

const sanitizeDiscountItem = (d, index) => {
  if (!d || typeof d !== 'object') return null;
  const nameAr = typeof d.nameAr === 'string' ? sanitize(d.nameAr).slice(0, 60) : '';
  if (!nameAr) return null;
  const nameEn = typeof d.nameEn === 'string' ? sanitize(d.nameEn).slice(0, 60) : '';
  const type = d.type === 'FIXED' ? 'FIXED' : 'PERCENTAGE';
  const rawVal = Number(d.value);
  const value = Number.isFinite(rawVal) && rawVal >= 0
    ? (type === 'PERCENTAGE' ? Math.min(100, Math.round((rawVal + Number.EPSILON) * 100) / 100) : Math.round((rawVal + Number.EPSILON) * 100) / 100)
    : 0;
  const code = typeof d.code === 'string' && d.code.trim() ? sanitize(d.code).toUpperCase().slice(0, 30) : undefined;
  const minSiblings = Number(d.minSiblings) > 1 ? parseInt(d.minSiblings, 10) : undefined;
  const isActive = d.isActive !== false;
  const description = typeof d.description === 'string' ? sanitize(d.description).slice(0, 200) : undefined;
  const id = typeof d.id === 'string' && d.id.trim() ? sanitize(d.id.trim()) : `disc_${Date.now()}_${index}`;

  return {
    id,
    nameAr,
    ...(nameEn ? { nameEn } : {}),
    type,
    value,
    ...(code ? { code } : {}),
    ...(minSiblings ? { minSiblings } : {}),
    isActive,
    ...(description ? { description } : {}),
  };
};

const sanitizeDiscounts = (list) => {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeDiscountItem).filter(Boolean);
};

const DISALLOWED_ROLES = new Set(['SHIPPING_CLIENT', 'STUDENT', 'CUSTOMER', 'COURIER']);

const resolveCompanyId = (req) => {
  const userRole = String(req.user?.role || '').toUpperCase();
  if (DISALLOWED_ROLES.has(userRole)) return null;
  const headerCid = req.headers?.['x-company-id'] || req.headers?.['X-Company-Id'] || req.query?.companyId;
  if (headerCid) {
    const trimmedCid = String(headerCid).trim();
    if (userRole === 'SUPER_ADMIN') return trimmedCid;
    if (req.user?.companyId === trimmedCid) return trimmedCid;
    const hasCompany = Array.isArray(req.user?.userCompanies) && req.user.userCompanies.some(uc => uc.companyId === trimmedCid || uc.company?.id === trimmedCid);
    if (hasCompany) return trimmedCid;
    return null;
  }
  return req.user?.companyId || req.user?.effectiveCompanyId || req.user?.userCompanies?.[0]?.companyId || null;
};

const resolveAuditCompanyId = (req, resolvedCompanyId) => {
  return (
    resolvedCompanyId ||
    req.user?.companyId ||
    req.user?.effectiveCompanyId ||
    req.user?.userCompanies?.[0]?.companyId ||
    null
  );
};

const SETTINGS_MANAGE_PERMISSIONS = ['settings.manage', 'education.settings.manage'];

const hasEducationSettingsManagePermission = async (req, companyId) => {
  if (!req.user) return false;
  const userRole = String(req.user?.role || '').toUpperCase();
  if (DISALLOWED_ROLES.has(userRole)) return false;
  if (req.user?.service === true || userRole === 'AI_SERVICE') return true;
  if (['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'].includes(userRole)) return true;

  // Prefer DB-loaded userPermissions (populated by verifyToken.authenticateToken)
  if (Array.isArray(req.user?.userPermissions)) {
    return SETTINGS_MANAGE_PERMISSIONS.some((p) => req.user.userPermissions.includes(p));
  }

  // Fallback for direct token/unit test mocks where userPermissions is not populated
  if (Array.isArray(req.user?.permissions) && SETTINGS_MANAGE_PERMISSIONS.some((p) => req.user.permissions.includes(p))) {
    return true;
  }

  if (req.user?.id && companyId && typeof permissionService?.getUserPermissions === 'function') {
    try {
      const dbPerms = await permissionService.getUserPermissions(req.user.id, companyId);
      if (Array.isArray(dbPerms) && SETTINGS_MANAGE_PERMISSIONS.some((p) => dbPerms.includes(p))) {
        return true;
      }
    } catch {
      // Ignore DB lookup errors if permission table/mock is absent
    }
  }

  return false;
};

const logForbiddenAttempt = async (req, companyId) => {
  const auditCompanyId = resolveAuditCompanyId(req, companyId);
  if (!auditCompanyId) return;
  await logEducationEvent({
    companyId: auditCompanyId,
    req,
    action: 'UPDATE_EDUCATION_SETTINGS',
    entityType: 'SETTINGS',
    entityId: auditCompanyId,
    isSuccess: false,
    severity: 'HIGH',
    errorMessage: 'FORBIDDEN'
  });
};

const FORBIDDEN_RESPONSE = {
  success: false,
  message: 'غير مصرح لك بتعديل إعدادات النظام التعليمي. هذه العملية مخصصة للمالك والمسؤولين فقط',
  code: 'FORBIDDEN'
};

const requireSettingsManage = async (req, res, next) => {
  try {
    const companyId = resolveCompanyId(req);
    const allowed = companyId ? await hasEducationSettingsManagePermission(req, companyId) : false;
    if (!allowed) {
      await logForbiddenAttempt(req, companyId);
      return res.status(403).json(FORBIDDEN_RESPONSE);
    }
    req._educationSettingsAuthorized = true;
    req._educationSettingsCompanyId = companyId;
    return next();
  } catch (error) {
    console.error('Error checking education settings permission:', error);
    return res.status(403).json(FORBIDDEN_RESPONSE);
  }
};

const getSettings = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = sharedDatabase.getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true, slug: true, publicCode: true, name: true, customDomain: true }
    });

    if (!company) {
      return res.status(404).json({ success: false, error: 'الشركة غير موجودة' });
    }

    let parsedSettings = {};
    try {
      parsedSettings = company.settings ? JSON.parse(company.settings) : {};
    } catch {
      parsedSettings = {};
    }

    const savedEducation = parsedSettings.educationSettings || {};

    // Check custom app name if set
    let appCustomName = null;
    try {
      const companyApp = await prisma.companyApp.findFirst({
        where: {
          companyId,
          OR: [
            { appId: 'education-app' },
            { app: { slug: 'education-app' } }
          ]
        },
        select: { customName: true }
      });
      if (companyApp?.customName) {
        appCustomName = companyApp.customName;
      }
    } catch {
      // Ignore
    }

    const systemTitle = savedEducation.systemTitle || appCustomName || "النظام التعليمي";
    const systemTitleEn = savedEducation.systemTitleEn || "Education System";

    // Mode: COURSES (Default) vs ACADEMIC
    const educationMode = savedEducation.educationMode
      ? (savedEducation.educationMode === 'ACADEMIC' ? 'ACADEMIC' : 'COURSES')
      : (savedEducation.enableSubjects ? 'ACADEMIC' : 'COURSES');
    const enableSubjects = educationMode === 'COURSES'
      ? false
      : (savedEducation.enableSubjects !== undefined ? Boolean(savedEducation.enableSubjects) : true);

    // Merge saved tabs with default tabs to guarantee all tabs exist
    const savedTabs = Array.isArray(savedEducation.tabs) ? savedEducation.tabs : [];
    const savedTabsMap = new Map();
    savedTabs.forEach((tab) => {
      if (tab && tab.id) {
        savedTabsMap.set(tab.id.toLowerCase(), tab);
      }
    });

    const enableDemoDay = savedEducation.enableDemoDay !== undefined
      ? Boolean(savedEducation.enableDemoDay)
      : (savedTabsMap.get('demo-day')?.visible === true);

    const mergedTabs = DEFAULT_EDUCATION_TABS.map((defTab, idx) => {
      const saved = savedTabsMap.get(defTab.id.toLowerCase());
      const isSubjectsTab = defTab.id.toLowerCase() === 'subjects';
      const isDemoDayTab = defTab.id.toLowerCase() === 'demo-day';
      if (saved) {
        const rawSavedAr = typeof saved.labelAr === 'string' ? saved.labelAr.trim() : '';
        const rawSavedEn = typeof saved.labelEn === 'string' ? saved.labelEn.trim() : '';
        const savedIcon = typeof saved.iconName === 'string' ? saved.iconName.trim() : '';
        const isVisible = defTab.locked
          ? true
          : (isSubjectsTab
            ? (enableSubjects && saved.visible !== false)
            : (isDemoDayTab
              ? (enableDemoDay && saved.visible !== false)
              : (saved.visible !== false)));
        return {
          ...defTab,
          labelAr: rawSavedAr && !isLegacyDefaultLabel(defTab.id, 'ar', rawSavedAr, saved.defaultLabelAr) ? rawSavedAr : defTab.labelAr,
          labelEn: rawSavedEn && !isLegacyDefaultLabel(defTab.id, 'en', rawSavedEn, saved.defaultLabelEn) ? rawSavedEn : defTab.labelEn,
          iconName: savedIcon || defTab.iconName,
          visible: isVisible,
          order: typeof saved.order === 'number' ? saved.order : idx
        };
      }
      return {
        ...defTab,
        visible: defTab.locked
          ? true
          : (isSubjectsTab
            ? enableSubjects
            : (isDemoDayTab
              ? enableDemoDay
              : defTab.visible)),
        order: idx
      };
    });

    // Sort by order
    mergedTabs.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    mergedTabs.forEach((t, i) => {
      t.order = i;
    });

    const customDiscounts = Array.isArray(savedEducation.customDiscounts) && savedEducation.customDiscounts.length > 0
      ? savedEducation.customDiscounts
      : DEFAULT_EDUCATION_DISCOUNTS;

    res.json({
      success: true,
      data: {
        systemTitle,
        systemTitleEn,
        educationMode,
        enableSubjects,
        enableDemoDay,
        pushFirstSaveWhatsApp: savedEducation.pushFirstSaveWhatsApp !== false,
        companySlug: company.slug || null,
        publicCode: company.publicCode || null,
        companyName: company.name || null,
        customDomain: company.customDomain || null,
        tabs: mergedTabs,
        customDiscounts
      }
    });
  } catch (error) {
    console.error('Error fetching education settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء جلب إعدادات النظام التعليمي' });
  }
};

const updateSettings = async (req, res) => {
  try {
    const companyId = req._educationSettingsCompanyId || resolveCompanyId(req);
    if (!req._educationSettingsAuthorized) {
      const allowed = companyId ? await hasEducationSettingsManagePermission(req, companyId) : false;
      if (!allowed) {
        await logForbiddenAttempt(req, companyId);
        return res.status(403).json(FORBIDDEN_RESPONSE);
      }
    }

    if (!companyId) return res.status(403).json({ success: false, error: 'معرف الشركة مطلوب' });

    const { systemTitle, systemTitleEn, tabs, educationMode, enableSubjects, enableDemoDay, pushFirstSaveWhatsApp, customDiscounts } = req.body || {};

    let hasIncomingTitle = false;
    let parsedIncomingTitle = "النظام التعليمي";
    if (systemTitle !== undefined && systemTitle !== null) {
      hasIncomingTitle = true;
      parsedIncomingTitle = sanitize(String(systemTitle));
      if (parsedIncomingTitle.length > 60) {
        return res.status(400).json({
          success: false,
          message: 'مسمى النظام يجب ألا يتجاوز 60 حرفاً'
        });
      }
    }

    let hasIncomingTitleEn = false;
    let parsedIncomingTitleEn = "Education System";
    if (systemTitleEn !== undefined && systemTitleEn !== null) {
      hasIncomingTitleEn = true;
      parsedIncomingTitleEn = sanitize(String(systemTitleEn));
      if (parsedIncomingTitleEn.length > 60) {
        return res.status(400).json({
          success: false,
          message: 'مسمى النظام بالإنجليزية يجب ألا يتجاوز 60 حرفاً'
        });
      }
    }

    const prisma = sharedDatabase.getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true, slug: true, publicCode: true, name: true, customDomain: true }
    });

    if (!company) {
      return res.status(404).json({ success: false, message: 'الشركة غير موجودة' });
    }

    let currentSettings = {};
    try {
      currentSettings = company.settings ? JSON.parse(company.settings) : {};
    } catch {
      currentSettings = {};
    }

    const existingEdu = currentSettings.educationSettings || {};
    const sanitizedTitle = hasIncomingTitle
      ? (parsedIncomingTitle || "النظام التعليمي")
      : (existingEdu.systemTitle || "النظام التعليمي");
    const sanitizedTitleEn = hasIncomingTitleEn
      ? (parsedIncomingTitleEn || "Education System")
      : (existingEdu.systemTitleEn || "Education System");

    const resolvedMode = educationMode !== undefined
      ? (educationMode === 'ACADEMIC' ? 'ACADEMIC' : 'COURSES')
      : (existingEdu.educationMode || (existingEdu.enableSubjects ? 'ACADEMIC' : 'COURSES'));

    const resolvedEnableSubjects = resolvedMode === 'COURSES'
      ? false
      : (enableSubjects !== undefined
        ? Boolean(enableSubjects)
        : (existingEdu.enableSubjects !== undefined ? Boolean(existingEdu.enableSubjects) : true));

    const resolvedEnableDemoDay = enableDemoDay !== undefined
      ? Boolean(enableDemoDay)
      : (existingEdu.enableDemoDay !== undefined
        ? Boolean(existingEdu.enableDemoDay)
        : (Array.isArray(tabs) ? (tabs.find(t => t && String(t.id).toLowerCase() === 'demo-day')?.visible === true) : false));

    const resolvedPushFirstSaveWhatsApp = typeof pushFirstSaveWhatsApp === 'boolean'
      ? pushFirstSaveWhatsApp
      : (existingEdu.pushFirstSaveWhatsApp !== false);

    const existingSavedTabsMap = new Map();
    if (Array.isArray(existingEdu.tabs)) {
      existingEdu.tabs.forEach((tab) => {
        if (tab && tab.id) {
          existingSavedTabsMap.set(String(tab.id).toLowerCase(), tab);
        }
      });
    }

    let validatedTabs = [];
    if (Array.isArray(tabs)) {
      for (let i = 0; i < tabs.length; i++) {
        const item = tabs[i];
        if (!item || typeof item !== 'object') continue;
        const id = sanitize(String(item.id || ''));
        if (!id) continue;

        const def = DEFAULT_EDUCATION_TABS.find((d) => d.id.toLowerCase() === id.toLowerCase());
        const existingTab = existingSavedTabsMap.get(id.toLowerCase());
        const key = item.key || def?.key || `/admin/education/${id}`;
        const defaultLabelAr = def?.defaultLabelAr || item.defaultLabelAr || id;
        const defaultLabelEn = def?.defaultLabelEn || item.defaultLabelEn || id;
        const rawIconName = sanitize(String(item.iconName || existingTab?.iconName || def?.iconName || "GraduationCap"));
        const iconName = rawIconName || def?.iconName || "GraduationCap";
        const locked = def?.locked === true;

        const rawLabelAr = item.labelAr !== undefined ? item.labelAr : defaultLabelAr;
        const cleanedLabelAr = (sanitize(String(rawLabelAr ?? '')) || defaultLabelAr).slice(0, 60);
        const labelAr = isLegacyDefaultLabel(id, 'ar', cleanedLabelAr, item.defaultLabelAr ?? existingTab?.defaultLabelAr) ? defaultLabelAr : cleanedLabelAr;

        const rawLabelEn = item.labelEn !== undefined ? item.labelEn : defaultLabelEn;
        const cleanedLabelEn = (sanitize(String(rawLabelEn ?? '')) || defaultLabelEn).slice(0, 60);
        const labelEn = isLegacyDefaultLabel(id, 'en', cleanedLabelEn, item.defaultLabelEn ?? existingTab?.defaultLabelEn) ? defaultLabelEn : cleanedLabelEn;

        const order = typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : i;
        const isSubjectsTab = id.toLowerCase() === 'subjects';
        const isDemoDayTab = id.toLowerCase() === 'demo-day';
        const visible = locked
          ? true
          : (isSubjectsTab
            ? resolvedEnableSubjects
            : (isDemoDayTab
              ? (enableDemoDay !== undefined ? resolvedEnableDemoDay : (item.visible === true))
              : (item.visible !== false)));

        validatedTabs.push({
          id,
          key,
          defaultLabelAr,
          defaultLabelEn,
          labelAr,
          labelEn,
          order,
          visible,
          locked,
          iconName
        });
      }
    } else {
      validatedTabs = DEFAULT_EDUCATION_TABS.map((def, idx) => {
        const saved = existingSavedTabsMap.get(def.id.toLowerCase());
        const isSubjectsTab = def.id.toLowerCase() === 'subjects';
        const isDemoDayTab = def.id.toLowerCase() === 'demo-day';
        if (saved) {
          const rawSavedAr = typeof saved.labelAr === 'string' ? sanitize(saved.labelAr) : '';
          const rawSavedEn = typeof saved.labelEn === 'string' ? sanitize(saved.labelEn) : '';
          return {
            ...def,
            labelAr: rawSavedAr && !isLegacyDefaultLabel(def.id, 'ar', rawSavedAr, saved.defaultLabelAr) ? rawSavedAr.slice(0, 60) : def.labelAr,
            labelEn: rawSavedEn && !isLegacyDefaultLabel(def.id, 'en', rawSavedEn, saved.defaultLabelEn) ? rawSavedEn.slice(0, 60) : def.labelEn,
            iconName: sanitize(String(saved.iconName || '')) || def.iconName,
            visible: def.locked ? true : (isSubjectsTab ? resolvedEnableSubjects : (isDemoDayTab ? resolvedEnableDemoDay : (saved.visible !== false))),
            order: typeof saved.order === 'number' && Number.isFinite(saved.order) ? saved.order : idx
          };
        }
        return {
          ...def,
          visible: def.locked
            ? true
            : (isSubjectsTab
              ? resolvedEnableSubjects
              : (isDemoDayTab
                ? resolvedEnableDemoDay
                : def.visible))
        };
      });
    }

    // Ensure all default tabs are present even if omitted by the frontend
    const existingIds = new Set(validatedTabs.map((t) => t.id.toLowerCase()));
    DEFAULT_EDUCATION_TABS.forEach((def, defIdx) => {
      if (!existingIds.has(def.id.toLowerCase())) {
        const saved = existingSavedTabsMap.get(def.id.toLowerCase());
        const isSubjectsTab = def.id.toLowerCase() === 'subjects';
        const isDemoDayTab = def.id.toLowerCase() === 'demo-day';
        validatedTabs.push({
          ...def,
          ...(saved ? {
            labelAr: typeof saved.labelAr === 'string' && sanitize(saved.labelAr) && !isLegacyDefaultLabel(def.id, 'ar', saved.labelAr, saved.defaultLabelAr)
              ? sanitize(saved.labelAr).slice(0, 60) : def.labelAr,
            labelEn: typeof saved.labelEn === 'string' && sanitize(saved.labelEn) && !isLegacyDefaultLabel(def.id, 'en', saved.labelEn, saved.defaultLabelEn)
              ? sanitize(saved.labelEn).slice(0, 60) : def.labelEn,
            iconName: sanitize(String(saved.iconName || '')) || def.iconName,
            visible: def.locked ? true : (isSubjectsTab ? resolvedEnableSubjects : (isDemoDayTab ? resolvedEnableDemoDay : (saved.visible !== false))),
            order: typeof saved.order === 'number' && Number.isFinite(saved.order) ? saved.order : validatedTabs.length + defIdx
          } : {
            visible: def.locked ? true : (isSubjectsTab ? resolvedEnableSubjects : (isDemoDayTab ? resolvedEnableDemoDay : def.visible)),
            order: validatedTabs.length + defIdx
          })
        });
      }
    });

    validatedTabs.sort((a, b) => a.order - b.order);
    validatedTabs.forEach((t, idx) => {
      t.order = idx;
    });

    // 1. Resolve custom dynamic discounts
    const resolvedCustomDiscounts = customDiscounts !== undefined
      ? sanitizeDiscounts(customDiscounts)
      : (existingEdu.customDiscounts || DEFAULT_EDUCATION_DISCOUNTS);

    // 2. Save educationSettings
    currentSettings.educationSettings = {
      systemTitle: sanitizedTitle,
      systemTitleEn: sanitizedTitleEn,
      educationMode: resolvedMode,
      enableSubjects: resolvedEnableSubjects,
      enableDemoDay: resolvedEnableDemoDay,
      pushFirstSaveWhatsApp: resolvedPushFirstSaveWhatsApp,
      tabs: validatedTabs,
      customDiscounts: resolvedCustomDiscounts
    };

    // 2. Synchronize into company.settings.sidebarSettings (supporting both array and { sections, items } shapes)
    const rawSidebar = currentSettings.sidebarSettings;
    if (rawSidebar && typeof rawSidebar === 'object' && !Array.isArray(rawSidebar)) {
      const nextSidebar = { ...rawSidebar };
      if (!nextSidebar.sections || typeof nextSidebar.sections !== 'object' || Array.isArray(nextSidebar.sections)) {
        nextSidebar.sections = {};
      }
      const existingSec = nextSidebar.sections.education || {};
      nextSidebar.sections.education = {
        ...existingSec,
        visible: existingSec.visible !== undefined ? existingSec.visible : true,
        labelAr: sanitizedTitle,
        labelEn: sanitizedTitleEn
      };
      if (nextSidebar.items && typeof nextSidebar.items === 'object' && !Array.isArray(nextSidebar.items)) {
        validatedTabs.forEach((tab) => {
          const itemPayload = {
            order: tab.order,
            visible: tab.visible,
            labelAr: tab.labelAr,
            labelEn: tab.labelEn,
            iconName: tab.iconName
          };
          nextSidebar.items[tab.key] = { ...(nextSidebar.items[tab.key] || {}), ...itemPayload };
          nextSidebar.items[`education-${tab.id.toLowerCase()}`] = {
            ...(nextSidebar.items[`education-${tab.id.toLowerCase()}`] || {}),
            ...itemPayload
          };
        });
      }
      currentSettings.sidebarSettings = nextSidebar;
    } else {
      let currentSidebar = Array.isArray(rawSidebar) ? [...rawSidebar] : [];
      const educationSidebarItems = [];

      const existingEduSection = currentSidebar.find(
        (it) => it && String(it.key || '').toLowerCase() === 'education'
      );
      educationSidebarItems.push({
        key: 'education',
        order: typeof existingEduSection?.order === 'number' ? existingEduSection.order : 10,
        visible: existingEduSection?.visible !== undefined ? existingEduSection.visible : true,
        labelAr: sanitizedTitle,
        labelEn: sanitizedTitleEn
      });

      validatedTabs.forEach((tab) => {
        const basePayload = {
          order: tab.order,
          visible: tab.visible,
          labelAr: tab.labelAr,
          labelEn: tab.labelEn,
          iconName: tab.iconName
        };
        educationSidebarItems.push({ key: tab.key, ...basePayload });
        educationSidebarItems.push({ key: tab.key.replace(/^\//, ''), ...basePayload });
        educationSidebarItems.push({ key: `education-${tab.id.toLowerCase()}`, ...basePayload });
        educationSidebarItems.push({ key: `education/${tab.id.toLowerCase()}`, ...basePayload });
      });

      const incomingKeys = new Set(educationSidebarItems.map((it) => it.key.toLowerCase()));
      const remainingSidebar = currentSidebar.filter((it) => it && it.key && !incomingKeys.has(String(it.key).toLowerCase()));
      currentSettings.sidebarSettings = [...remainingSidebar, ...educationSidebarItems];
    }

    // 3. Update companyApp customName if exists
    try {
      await prisma.companyApp.updateMany({
        where: {
          companyId,
          OR: [
            { appId: 'education-app' },
            { app: { slug: 'education-app' } }
          ]
        },
        data: {
          customName: sanitizedTitle
        }
      });
    } catch (caErr) {
      console.warn('⚠️ Could not update companyApp customName:', caErr.message);
    }

    // 4. Save to DB
    await prisma.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify(currentSettings) }
    });

    invalidateTeacherLabelCache(companyId);

    await logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_EDUCATION_SETTINGS',
      entityType: 'SETTINGS',
      entityId: companyId,
      details: { before: existingEdu, after: currentSettings.educationSettings }
    });

    res.json({
      success: true,
      data: {
        systemTitle: sanitizedTitle,
        systemTitleEn: sanitizedTitleEn,
        educationMode: resolvedMode,
        enableSubjects: resolvedEnableSubjects,
        enableDemoDay: resolvedEnableDemoDay,
        pushFirstSaveWhatsApp: resolvedPushFirstSaveWhatsApp,
        tabs: validatedTabs,
        customDiscounts: resolvedCustomDiscounts
      },
      message: 'تم حفظ إعدادات النظام التعليمي بنجاح'
    });
  } catch (error) {
    console.error('Error updating education settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء حفظ إعدادات النظام التعليمي', details: error.message });
  }
};

/**
 * جلب الخصومات المخصصة للشركة التعليمية
 */
const getDiscounts = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });

    const prisma = sharedDatabase.getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true }
    });

    if (!company) {
      return res.status(404).json({ success: false, error: 'الشركة غير موجودة' });
    }

    let parsedSettings = {};
    try {
      parsedSettings = company.settings ? JSON.parse(company.settings) : {};
    } catch {
      parsedSettings = {};
    }

    const savedEducation = parsedSettings.educationSettings || {};
    const discounts = Array.isArray(savedEducation.customDiscounts) && savedEducation.customDiscounts.length > 0
      ? savedEducation.customDiscounts
      : DEFAULT_EDUCATION_DISCOUNTS;

    res.json({ success: true, data: discounts });
  } catch (error) {
    console.error('Error fetching education discounts:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء جلب الخصومات المخصصة', details: error.message });
  }
};

/**
 * تحديث قائمة الخصومات المخصصة للشركة التعليمية
 */
const updateDiscounts = async (req, res) => {
  try {
    const companyId = req._educationSettingsCompanyId || resolveCompanyId(req);
    if (!req._educationSettingsAuthorized) {
      const allowed = companyId ? await hasEducationSettingsManagePermission(req, companyId) : false;
      if (!allowed) {
        await logForbiddenAttempt(req, companyId);
        return res.status(403).json(FORBIDDEN_RESPONSE);
      }
    }

    if (!companyId) return res.status(403).json({ success: false, error: 'معرف الشركة مطلوب' });

    const { discounts } = req.body || {};
    if (!Array.isArray(discounts)) {
      return res.status(400).json({ success: false, message: 'قائمة الخصومات مطلوبة كمصفوفة' });
    }

    const sanitized = sanitizeDiscounts(discounts);

    const prisma = sharedDatabase.getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true }
    });

    if (!company) {
      return res.status(404).json({ success: false, message: 'الشركة غير موجودة' });
    }

    let currentSettings = {};
    try {
      currentSettings = company.settings ? JSON.parse(company.settings) : {};
    } catch {
      currentSettings = {};
    }

    if (!currentSettings.educationSettings) {
      currentSettings.educationSettings = {};
    }

    const beforeDiscounts = currentSettings.educationSettings.customDiscounts || [];
    currentSettings.educationSettings.customDiscounts = sanitized;

    await prisma.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify(currentSettings) }
    });

    await logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_EDUCATION_DISCOUNTS',
      entityType: 'SETTINGS',
      entityId: companyId,
      details: { before: beforeDiscounts, after: sanitized }
    });

    res.json({
      success: true,
      data: sanitized,
      message: 'تم حفظ الخصومات المخصصة بنجاح'
    });
  } catch (error) {
    console.error('Error updating education discounts:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء حفظ الخصومات', details: error.message });
  }
};

/**
 * تبديل حالة تفعيل/تعطيل خصم مخصص محدد
 */
const toggleDiscount = async (req, res) => {
  try {
    const companyId = req._educationSettingsCompanyId || resolveCompanyId(req);
    if (!req._educationSettingsAuthorized) {
      const allowed = companyId ? await hasEducationSettingsManagePermission(req, companyId) : false;
      if (!allowed) {
        await logForbiddenAttempt(req, companyId);
        return res.status(403).json(FORBIDDEN_RESPONSE);
      }
    }

    if (!companyId) return res.status(403).json({ success: false, error: 'معرف الشركة مطلوب' });

    const { id } = req.params;
    const { isActive } = req.body || {};

    const prisma = sharedDatabase.getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true }
    });

    if (!company) {
      return res.status(404).json({ success: false, message: 'الشركة غير موجودة' });
    }

    let currentSettings = {};
    try {
      currentSettings = company.settings ? JSON.parse(company.settings) : {};
    } catch {
      currentSettings = {};
    }

    if (!currentSettings.educationSettings) {
      currentSettings.educationSettings = {};
    }

    let discounts = Array.isArray(currentSettings.educationSettings.customDiscounts) && currentSettings.educationSettings.customDiscounts.length > 0
      ? [...currentSettings.educationSettings.customDiscounts]
      : [...DEFAULT_EDUCATION_DISCOUNTS];

    const idx = discounts.findIndex((d) => String(d.id) === String(id));
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'الخصم المحدد غير موجود' });
    }

    discounts[idx] = {
      ...discounts[idx],
      isActive: isActive !== undefined ? Boolean(isActive) : !discounts[idx].isActive
    };

    currentSettings.educationSettings.customDiscounts = discounts;

    await prisma.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify(currentSettings) }
    });

    res.json({
      success: true,
      data: discounts[idx],
      message: 'تم تحديث حالة الخصم بنجاح'
    });
  } catch (error) {
    console.error('Error toggling education discount:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء تبديل حالة الخصم', details: error.message });
  }
};

module.exports = {
  DEFAULT_EDUCATION_TABS,
  requireSettingsManage,
  getSettings,
  updateSettings,
  getDiscounts,
  updateDiscounts,
  toggleDiscount
};
