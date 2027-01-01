import { readSavedEducationTabLabel } from "./educationLabels";
import { WhatsAppIcon, TelegramIcon, FacebookIcon, InstagramIcon } from '../components/icons/brands';
import { AlertTriangle, Archive, ArrowLeftRight, Award, BadgePercent, Ban, Banknote, BarChart3, Bell, BellPlus, BellRing, BookOpen, Bot, Box, Briefcase, Building, Building2, Calculator, Calendar, CalendarDays, CheckCircle2, HelpCircle, CircleUser, ClipboardCheck, ClipboardList, Clock, Coins, Columns3, Clapperboard, Cog, CreditCard, DollarSign, DoorOpen, Download, Eye, FileBarChart, FileText, Filter, FlaskConical, FolderOpen, FolderTree, Gift, GitBranch, Globe, GraduationCap, Grid3x3, HeartHandshake, Heart, Home, Dna, Image, Inbox, Key, LayoutDashboard, Lightbulb, LineChart, Link, ListChecks, ListOrdered, ListTree, MapPin, Megaphone, MessageSquare, Monitor, Paintbrush, Palette, Package, PackageCheck, Percent, PhoneCall, Plus, PlugZap, Presentation, Printer, Radio, Receipt, RefreshCcw, Rocket, Ruler, ScanLine, Search, Send, Settings, Settings2, ShieldAlert, ShieldCheck, ShoppingBag, ShoppingCart, Sparkles, Volume2, SquarePen, Star, Store, Table2, Tag, Target, Terminal, Ticket, TrendingUp, Trophy, Truck, Undo2, UserPlus, Users, Wallet, Wrench, XCircle, Zap, Radiation, Landmark, Stethoscope, Coffee, Sliders, Trash2, History, Factory, Layers } from 'lucide-react'
import {
    EducationSettingsData,
    EducationTabSetting,
    SidebarManagementData,
    SidebarSection,
    SidebarSectionSettings,
} from '../types/layout';
import { APP_REGISTRY } from './appRegistry';
import { STORE_APP_SLUGS } from '../utils/storeShortcut';
import { companyAccess } from '../utils/companyAccess';
import { workPages } from '../pages/my-work/workPages'
import { getSuperAdminMenuGroups, type SuperAdminMenuGroup } from './superAdminMenuConfig';

type SidebarCompany = {
    activeApps?: unknown[];
    isCurrent?: boolean;
    name?: string | null;
    plan?: string | null;
    sidebarLayout?: string | null;
    aiToolsEnabled?: boolean;
};

type SidebarUser = {
    affiliate?: {
        canCreateOrdersForOthers?: boolean | null;
        canViewCustomerData?: boolean | null;
        status?: string | null;
    } | null;
    companies?: SidebarCompany[] | null;
    company?: SidebarCompany | null;
    email?: string | null;
    id?: number | string | null;
    role?: string | null;
    permissions?: string[];
    settings?: string | Record<string, unknown> | null;
    isDentalTechnician?: boolean;
    dentalRole?: string;
    canViewFinancials?: boolean;
};

const hasRoleAccess = (userRole: string | undefined | null, requiredRoles: string[] | undefined): boolean => {
    if (!requiredRoles || requiredRoles.length === 0) return true;
    if (!userRole) return false;
    return requiredRoles.includes(userRole);
};

const getItemId = (item: { to: string; itemId?: string }): string => {
    return item.itemId || item.to.replace(/[^a-zA-Z0-9]/g, '_');
};

const filterChildItems = (
    children: SidebarItem['children'],
    userRole: string | undefined,
    userPerms: string[] | undefined,
): SidebarItem['children'] => {
    if (!children || children.length === 0) return undefined;
    const isSuperOrAdmin = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'].includes(userRole || '');
    const perms = userPerms || [];
    const mapped = children.map((child) => {
        const roleAccess = hasRoleAccess(userRole, child.requiredRoles);
        const permAccess = isSuperOrAdmin || !child.requiredPermissions || child.requiredPermissions.length === 0 ||
            child.requiredPermissions.some(p => perms.includes(p));
        return {
            ...child,
            hidden: !(roleAccess && permAccess) || child.hidden === true,
        };
    });
    return mapped.some((c) => !c.hidden) ? mapped : undefined;
};

const mergeSectionOverrides = (
    section: SidebarSection,
    dbSection: SidebarSectionSettings | undefined,
    userDb: SidebarSectionSettings | undefined,
    userRole: string | undefined | null,
    userPerms?: string[],
): SidebarSection => {
    // Layer 1: Company-level settings
    // Layer 2: User-level settings (override company settings)
    const effectiveRoles = userDb?.requiredRoles ?? dbSection?.requiredRoles;
    const sectionRoleAccess = hasRoleAccess(userRole, effectiveRoles);

    // Respect original hidden (app deactivation, role restrictions, etc.)
    // even if DB/user settings say visible
    if (section.hidden === true || !sectionRoleAccess) {
        return { ...section, hidden: true };
    }

    // Apply DB/user visibility — but only user-level settings can hide a
    // runtime-visible section. Company-level DB settings cannot override
    // app-gated visibility, preventing stale "visible: false" data from
    // keeping a section hidden after its required app is reactivated.
    const effectiveVisible = userDb?.visible ?? (section.hidden === false ? undefined : dbSection?.visible);
    const sectionVisible = effectiveVisible !== false;
    if (!sectionVisible) {
        return { ...section, hidden: true };
    }

    const effectiveItems = userDb?.items ?? dbSection?.items;

    const overriddenItems = section.items
        .map((item) => {
            const itemId = getItemId(item);
            const dbItem = effectiveItems?.[itemId];

            // Check item-level requiredPermissions (from code, not DB)
            const isSuperOrAdmin = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'].includes(userRole || '');
            const itemPermissionAccess = isSuperOrAdmin || !item.requiredPermissions || item.requiredPermissions.length === 0 ||
                (userPerms && item.requiredPermissions.some(p => userPerms.includes(p)));

            const filteredChildren = filterChildItems(item.children, userRole, userPerms);

            if (!dbItem) {
                // No DB override, just apply permission-based hiding
                const isHidden = !itemPermissionAccess || item.hidden === true;
                return { ...item, hidden: isHidden, itemId, ...(filteredChildren ? { children: filteredChildren } : { children: undefined }) };
            }

            const itemVisible = dbItem.visible !== false;
            const itemEnabled = dbItem.enabled !== false;
            const itemRoleAccess = hasRoleAccess(userRole, dbItem.requiredRoles);

            const isHidden = !itemVisible || !itemEnabled || !itemRoleAccess || !itemPermissionAccess || item.hidden === true;

            return { ...item, hidden: isHidden, itemId, requiredRoles: dbItem.requiredRoles, ...(filteredChildren ? { children: filteredChildren } : { children: undefined }) };
        })
        .sort((a, b) => {
            const aId = getItemId(a);
            const bId = getItemId(b);
            const aOrder = effectiveItems?.[aId]?.order ?? 0;
            const bOrder = effectiveItems?.[bId]?.order ?? 0;
            return aOrder - bOrder;
        });

    return { ...section, items: overriddenItems };
};

const DOMAIN_PERMISSIONS: Record<string, string[]> = {
    'main': ['dashboard.view'],
    'unified-inbox-section': ['inbox.view', 'inbox.view.own', 'inbox.view.team', 'inbox.view.all', 'conversations.view', 'facebook.view', 'instagram.view', 'whatsapp.view', 'telegram.view'],
    'ai-operator': ['ai.operator.view', 'ai.config', 'ai.agents'],
    'facebook': ['inbox.view', 'inbox.view.own', 'inbox.view.team', 'inbox.view.all', 'conversations.view', 'facebook.view', 'facebook.pages'],
    'instagram': ['inbox.view', 'inbox.view.own', 'inbox.view.team', 'inbox.view.all', 'conversations.view', 'instagram.view'],
    'whatsapp': ['whatsapp.view', 'whatsapp.sessions', 'inbox.view', 'inbox.view.own', 'inbox.view.team', 'inbox.view.all', 'conversations.view'],
    'messaging-automation': ['whatsapp.broadcast', 'marketing.broadcast', 'ai.operator.view'],
    'telegram': ['telegram.view', 'inbox.view', 'inbox.view.own', 'inbox.view.team', 'inbox.view.all', 'conversations.view'],
    'orders': [
        'orders.view', 'orders.create', 'orders.edit', 'orders.delete', 'orders.status.change', 'orders.assign', 'orders.export',
        'orders.incomplete.view', 'orders.preparation.view', 'orders.workspace.view', 'orders.confirmation.view',
        'orders.quickstatus.view', 'orders.turbo.view', 'orders.bosta.view', 'orders.stats.view',
        'orders.automation.view', 'orders.invoices.view', 'orders.manual.create', 'orders.status-summary.view',
        'orders.returns.view', 'orders.shipping.view', 'orders.tickets.view', 'orders.bulk-search.view',
        'orders.pos.view', 'orders.settings.view', 'orders.customer-blocks.view', 'orders.turbo-settings.view',
        'orders.return-settings.view', 'orders.cancellation-reasons.view', 'orders.integrations.view',
        'orders.workflow.view', 'orders.product-reviews.view', 'orders.whatsapp-notifications.view',
    ],
    'internal-courier-fleet': ['courier.view', 'orders.shipping.view', 'courier.manage', 'courier.runs.view', 'courier.settlement.view'],
    'shipping-ops': ['shipping.ops.view', 'orders.shipping.view', 'shipping.ops.manage'],
    'agent-reports': ['reports.view', 'reports.view.team', 'reports.view.all', 'dashboard.view'],
    'orders-analytics': ['reports.view', 'orders.stats.view', 'analytics.view'],
    'products': ['products.view'],
    'blog': ['blog.view', 'storefront.pages'],
    'storefront-design': ['storefront.theme', 'storefront.pages', 'settings.manage'],
    'customers': ['customers.view', 'customers.view.own', 'customers.view.team', 'customers.view.all'],
    'procurement': ['procurement.view', 'finance.view', 'finance.invoices', 'finance.payments'],
    'cafe': ['cafe.view', 'cafe.pos.access', 'orders.pos.view'],
    'treasury-expenses': ['treasury.view', 'finance.invoices', 'finance.payments'],
    'wholesale': ['wholesale.view', 'wholesale.manage'],
    'affiliate': ['marketing.campaigns', 'marketing.coupons'],
    'amazon-affiliate': ['marketing.campaigns'],
    'marketplace-hub': ['products.view', 'dashboard.view'],
    'platform-partner': ['marketing.campaigns'],
    'inventory': ['inventory.view', 'inventory.manage'],
    'marketing-agency': ['dashboard.view', 'settings.view', 'marketing.campaigns'],
    'marketing': ['marketing.campaigns', 'marketing.coupons', 'marketing.broadcast', 'facebook.ads'],
    'competitors': ['competitors.view', 'competitors.manage'],
    'company': ['settings.view', 'users.view', 'roles.view', 'settings.roles.manage'],
    'hr': ['hr.employees', 'hr.attendance', 'hr.payroll'],
    'appointments': ['medical.view', 'medical.appointments.manage'],
    'medical-center': ['medical.view', 'medical.patients.manage', 'medical.appointments.manage', 'medical.invoices.manage'],
    'lab': ['lab.view', 'lab.tests.manage', 'lab.patients.manage', 'lab.invoices.manage'],
    'dental-lab': ['dentallab.view', 'dentallab.cases.manage', 'dentallab.bench.access'],
    'accounting': ['accounting.view', 'accounting.coa.manage', 'accounting.reports.view'],
    'manufacturing': ['manufacturing.view', 'manufacturing.orders.manage', 'manufacturing.boms.manage'],
    'academy': ['academy.view', 'academy.courses.manage', 'academy.students.manage'],
    'education': ['academy.view', 'education.view', 'education.settings.manage', 'settings.manage'],
    'radiology': ['radiology.view', 'radiology.queue.manage', 'radiology.reports.manage'],
    'hotel': ['hotel.view'],
    'forms': ['forms.view', 'forms.manage'],
    'service-requests': ['services.view', 'services.manage'],
    'tasks': ['tasks.view', 'tasks.create', 'tasks.manage'],
    'marketplace': ['settings.view', 'settings.manage'],
    'analytics': ['reports.view', 'analytics.view'],
    'notifications': ['settings.view', 'notifications.view']
};

const hasPermissionAccessForSection = (user: SidebarUser | undefined, sectionId: string): boolean => {
    if (!user) return false;
    
    // Super Admin and Company Owners/Admins have access to all active sections
    if (['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'].includes(user.role || '')) return true;
    
    // Super admin exclusive platform sections
    if (sectionId.startsWith('platform-')) {
        return user.role === 'SUPER_ADMIN';
    }

    // Each company decides there what the person sees, so a role without permissions in the open one still gets in.
    if (sectionId === 'my-work') return true;

    const userPerms = user.permissions || [];
    
    // Built-in roles with no explicit permissions assigned:
    // Fail-safe: deny access so that sections are hidden until permissions are properly loaded.
    const BUILT_IN_ROLES = ['MANAGER', 'AGENT', 'AFFILIATE', 'MERCHANT'];
    if (BUILT_IN_ROLES.includes(user.role || '') && userPerms.length === 0) {
        return false;
    }
    
    // Account self-service and basic preferences are accessible to authenticated staff
    if (sectionId === 'settings' || sectionId === 'my-account') return true;

    const reqPerms = DOMAIN_PERMISSIONS[sectionId];
    if (reqPerms && reqPerms.length > 0) {
        return reqPerms.some(p => userPerms.includes(p));
    }
    
    // Strict Default-Deny: any section not explicitly permitted is hidden
    return false;
};

const LOCKED_SIDEBAR_KEYS = new Set([
    'dashboard',
    'main',
    'settings',
    '/company-dashboard',
    '/settings',
]);

const EDUCATION_ICON_MAP: Record<string, any> = {
    BarChart3,
    BookOpen,
    Gift,
    Users,
    GraduationCap,
    CalendarDays,
    DollarSign,
    Layers,
    CreditCard,
    Clock,
    Megaphone,
    Settings,
    History,
    Building2,
    Presentation,
    PhoneCall,
    GitBranch,
    MessageSquare,
};

interface EducationTabDef {
    id: string;
    to: string;
    itemId: string;
    icon: unknown;
    i18nKey: string;
    defaultFallbackAr?: string;
    defaultHidden?: boolean;
    locked?: boolean;
    requiredRoles?: string[];
    requiredPermissions?: string[];
    /** Heading the item sits under in the menu; items are kept together by group. */
    group?: EducationMenuGroup;
}

type EducationMenuGroup = "today" | "students" | "academic" | "finance" | "growth" | "system";

const EDUCATION_MENU_GROUPS: Array<{ id: EducationMenuGroup; ar: string; en: string }> = [
    { id: "today", ar: "اليوم", en: "Today" },
    { id: "students", ar: "الطلاب", en: "Students" },
    { id: "academic", ar: "الدراسة", en: "Academics" },
    { id: "finance", ar: "الحسابات", en: "Finance" },
    { id: "growth", ar: "التسويق والتقارير", en: "Marketing & reports" },
    { id: "system", ar: "النظام", en: "System" },
];

const EDUCATION_TAB_DEFS: EducationTabDef[] = [
    { id: 'dashboard', to: '/admin/education/dashboard', itemId: 'education-dashboard', icon: BarChart3, i18nKey: 'sidebar.educationDashboard', requiredPermissions: ['education.view'], group: 'today' },
    { id: 'branches', to: '/admin/education/branches', itemId: 'education-branches', icon: Building2, i18nKey: 'sidebar.educationBranches', defaultFallbackAr: 'الفروع والقاعات', requiredPermissions: ['education.view', 'education.groups.view'], group: 'academic' },
    { id: 'subjects', to: '/admin/education/subjects', itemId: 'education-subjects', icon: BookOpen, i18nKey: 'sidebar.educationSubjects', defaultHidden: true, requiredPermissions: ['education.view', 'education.packages.manage'], group: 'academic' },
    { id: 'packages', to: '/admin/education/packages', itemId: 'education-packages', icon: Gift, i18nKey: 'sidebar.educationPackages', requiredPermissions: ['education.view', 'education.packages.manage'], group: 'academic' },
    { id: 'groups', to: '/admin/education/groups', itemId: 'education-groups', icon: Users, i18nKey: 'sidebar.educationGroups', defaultFallbackAr: 'المجموعات', requiredPermissions: ['education.view', 'education.groups.view'], group: 'academic' },
    { id: 'rooms-live', to: '/admin/education/rooms', itemId: 'education-rooms-live', icon: DoorOpen, i18nKey: 'sidebar.educationRoomsLive', defaultFallbackAr: 'القاعات الآن', requiredPermissions: ['education.view', 'education.groups.view'], group: 'today' },
    { id: 'students', to: '/admin/education/students', itemId: 'education-students', icon: Users, i18nKey: 'sidebar.educationStudents', requiredPermissions: ['education.view', 'education.students.view'], group: 'students' },
    { id: 'teachers', to: '/admin/education/teachers', itemId: 'education-teachers', icon: GraduationCap, i18nKey: 'sidebar.educationTeachers', requiredPermissions: ['education.view', 'education.teachers.manage'], group: 'academic' },
    { id: 'enrollments', to: '/admin/education/enrollments', itemId: 'education-enrollments', icon: Layers, i18nKey: 'sidebar.educationEnrollments', requiredPermissions: ['education.view', 'education.financials.view', 'education.students.view'], group: 'students' },
    { id: 'exams', to: '/admin/education/exams', itemId: 'education-exams', icon: Award, i18nKey: 'sidebar.educationExams', defaultFallbackAr: 'الامتحانات والشهادات', requiredPermissions: ['education.view'], group: 'students' },
    { id: 'payments', to: '/admin/education/payments', itemId: 'education-payments', icon: CreditCard, i18nKey: 'sidebar.educationPayments', defaultFallbackAr: 'المدفوعات', requiredPermissions: ['education.financials.view', 'education.financials.collect'], group: 'finance' },
    { id: 'teacher-payments', to: '/admin/education/teacher-payments', itemId: 'education-teacher-payments', icon: DollarSign, i18nKey: 'sidebar.educationTeacherPayments', requiredPermissions: ['education.financials.view'], group: 'finance' },
    { id: 'sessions', to: '/admin/education/sessions', itemId: 'education-sessions', icon: Clock, i18nKey: 'sidebar.educationSessions', requiredPermissions: ['education.view', 'education.sessions.manage'], group: 'academic' },
    { id: 'calendar', to: '/admin/education/calendar', itemId: 'education-calendar', icon: CalendarDays, i18nKey: 'sidebar.educationCalendar', requiredPermissions: ['education.view'], group: 'today' },
    { id: 'confirmation', to: '/admin/education/confirmation', itemId: 'education-confirmation', icon: PhoneCall, i18nKey: 'sidebar.educationConfirmation', defaultFallbackAr: 'التأكيد والمتابعة', requiredPermissions: ['education.view', 'education.demoday.manage'], group: 'today' },
    { id: 'demo-day', to: '/admin/education/demo-day', itemId: 'education-demo-day', icon: Presentation, i18nKey: 'sidebar.educationDemoDay', defaultFallbackAr: 'الفعالية', defaultHidden: true, requiredPermissions: ['education.view', 'education.demoday.manage'], group: 'growth' },
    { id: 'coupons', to: '/admin/education/coupons', itemId: 'education-coupons', icon: Tag, i18nKey: 'sidebar.educationCoupons', defaultFallbackAr: 'أكواد الخصم', requiredPermissions: ['education.financials.view', 'education.financials.collect'], group: 'growth' },
    { id: 'partners', to: '/admin/education/partners', itemId: 'education-partners', icon: HeartHandshake, i18nKey: 'sidebar.educationPartners', defaultFallbackAr: 'الشركاء', requiredPermissions: ['education.financials.view', 'education.financials.collect'], group: 'growth' },
    // flows left the menu 2026-12-28: what it saves drives no message; the route stays for old links.
    { id: 'funnel', to: '/admin/education/funnel', itemId: 'education-funnel', icon: Megaphone, i18nKey: 'sidebar.educationFunnel', requiredPermissions: ['education.view', 'education.reports.view'], group: 'growth' },
    { id: 'reports', to: '/admin/education/reports', itemId: 'education-reports', icon: BarChart3, i18nKey: 'sidebar.educationReports', defaultFallbackAr: 'التقارير', requiredPermissions: ['education.view', 'education.reports.view'], group: 'growth' },
    {
        id: 'settings',
        to: '/admin/education/settings',
        itemId: 'education-settings',
        icon: Settings,
        i18nKey: 'sidebar.educationSettings',
        defaultFallbackAr: 'إعدادات النظام',
        group: 'system',
        locked: true,
        requiredRoles: ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'],
        requiredPermissions: ['settings.manage', 'education.settings.manage'],
    },
    {
        id: 'logs',
        to: '/admin/education/logs',
        itemId: 'education-logs',
        icon: History,
        i18nKey: 'sidebar.educationLogs',
        defaultFallbackAr: 'سجل النشاط',
        group: 'system',
        locked: true,
        requiredRoles: ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'],
        requiredPermissions: ['settings.manage', 'education.settings.manage'],
    },
];

// Education-only companies hide the storefront section that normally hosts the
// knowledge base pages, so give them their own entry points next to Reports.
const EDUCATION_KNOWLEDGE_TAB_DEFS: EducationTabDef[] = [
    { id: 'faqs', to: '/admin/faqs', itemId: 'education-faqs', icon: HelpCircle, i18nKey: 'sidebar.faqs', defaultFallbackAr: 'الأسئلة الشائعة', requiredPermissions: ['education.view'], group: 'system' },
    { id: 'policies', to: '/admin/policies', itemId: 'education-policies', icon: ClipboardCheck, i18nKey: 'sidebar.policies', defaultFallbackAr: 'السياسات', requiredPermissions: ['education.view'], group: 'system' },
];

const buildEducationSection = (
    t: (key: string, fallback?: string) => string,
    isEn: boolean,
    isAppInstalled: (slug: string) => boolean,
    educationSettings?: EducationSettingsData | null,
    showKnowledgeLinks = false,
): SidebarSection => {
    const title = educationSettings
        ? (isEn
            ? (educationSettings.systemTitleEn || educationSettings.systemTitle || t('sidebar.educationModule'))
            : (educationSettings.systemTitle || educationSettings.systemTitleEn || t('sidebar.educationModule')))
        : t('sidebar.educationModule');

    const eduMode = educationSettings?.educationMode
        ?? (educationSettings?.enableSubjects ? 'ACADEMIC' : 'COURSES');
    const enableSubjects = eduMode === 'COURSES'
        ? false
        : (educationSettings?.enableSubjects !== undefined ? Boolean(educationSettings.enableSubjects) : false);

    const savedTabs = Array.isArray(educationSettings?.tabs) ? educationSettings.tabs : [];
    const savedTabsMap = new Map<string, EducationTabSetting>();
    savedTabs.forEach((tab) => {
        if (tab && tab.id) {
            savedTabsMap.set(tab.id.toLowerCase(), tab);
        }
    });

    const enableDemoDay = educationSettings?.enableDemoDay !== undefined
        ? Boolean(educationSettings.enableDemoDay)
        : (savedTabsMap.get('demo-day')?.visible === true);

    const tabDefs = showKnowledgeLinks
        ? [...EDUCATION_TAB_DEFS, ...EDUCATION_KNOWLEDGE_TAB_DEFS]
        : EDUCATION_TAB_DEFS;

    const items = tabDefs.map((def, idx) => {
        const saved = savedTabsMap.get(def.id.toLowerCase());
        const isSubjects = def.id === 'subjects';
        const isDemoDay = def.id === 'demo-day';
        const i18nLabel = def.defaultFallbackAr ? t(def.i18nKey, def.defaultFallbackAr) : t(def.i18nKey);

        let label = i18nLabel;
        if (saved) {
            label = readSavedEducationTabLabel(saved, isEn) || i18nLabel;
        }

        const icon = (saved?.iconName && EDUCATION_ICON_MAP[saved.iconName]) || def.icon;
        const hidden = def.locked
            ? false
            : (isSubjects
                ? !(enableSubjects && (saved ? saved.visible !== false : true))
                : (isDemoDay
                    ? !(enableDemoDay && (saved ? saved.visible !== false : true))
                    : (saved ? saved.visible === false : Boolean(def.defaultHidden))));
        const hasCustomOrder = typeof saved?.order === 'number';
        const order = hasCustomOrder
            ? saved.order
            : (savedTabsMap.size > 0 ? tabDefs.length + idx : idx);

        const groupIndex = EDUCATION_MENU_GROUPS.findIndex((g) => g.id === def.group);
        const group = groupIndex >= 0 ? EDUCATION_MENU_GROUPS[groupIndex] : undefined;

        return {
            to: def.to,
            itemId: def.itemId,
            icon,
            label,
            hidden,
            requiredRoles: def.requiredRoles,
            requiredPermissions: def.requiredPermissions,
            groupLabel: group ? (isEn ? group.en : group.ar) : undefined,
            _group: groupIndex < 0 ? EDUCATION_MENU_GROUPS.length : groupIndex,
            _order: order,
        };
    // A company's saved order still applies, but only inside each group.
    }).sort((a, b) => (a._group - b._group) || ((a._order ?? 0) - (b._order ?? 0)))
        // Renumber so later steps that sort by _order keep the groups together.
        .map(({ _group, ...item }, idx) => ({ ...item, _order: idx }));

    return {
        id: 'education',
        title,
        icon: GraduationCap,
        hidden: !isAppInstalled('education-app'),
        items,
    };
};

interface SavedSidebarCustomItem {
    key: string;
    order: number;
    visible: boolean;
    labelAr?: string;
    labelEn?: string;
}

const EDUCATION_COLLISION_LABELS = new Set([
    'إعدادات وتخصيص السكاشن',
    'إعدادات النظام',
    'Sections & System Settings',
    'Education Settings',
]);

const CORE_TOP_SECTION_KEYS = new Set([
    'main',
    'dashboard',
    'orders',
    'products',
    'customers',
    'marketing',
    'storefront',
    'storefront-design',
]);

/**
 * Compute anchored section sort orders so unsaved/newly added sections slot
 * directly after their preceding section instead of jumping to 0 or 9999+.
 */
const computeAnchoredSectionOrders = (
    sections: SidebarSection[],
    getExplicitOrder: (section: SidebarSection) => number | undefined,
): Map<string, number> => {
    const orders = new Map<string, number>();
    let anchorOrder = -1000;
    let unsavedOffset = 0;

    for (const section of sections) {
        const explicit = getExplicitOrder(section);
        if (typeof explicit === 'number' && Number.isFinite(explicit)) {
            const scaled = explicit * 1000;
            orders.set(section.id, scaled);
            anchorOrder = scaled;
            unsavedOffset = 0;
        } else {
            unsavedOffset += 1;
            orders.set(section.id, anchorOrder + unsavedOffset);
        }
    }

    return orders;
};

const applySidebarOverrides = (
    sections: SidebarSection[],
    managementData: SidebarManagementData | undefined | any,
    userRole: string | undefined | null,
    userSettings?: { enabled: boolean; sections: Record<string, SidebarSectionSettings> } | undefined,
    user?: SidebarUser | undefined,
    isEn?: boolean,
    educationSettings?: EducationSettingsData | null,
): SidebarSection[] => {
    let savedItemsList: SavedSidebarCustomItem[] | null = null;
    const labelsMap = new Map<string, string>();
    const appCustomNamesMap = new Map<string, string>();

    if (Array.isArray(managementData)) {
        savedItemsList = managementData as SavedSidebarCustomItem[];
    } else if (managementData && typeof managementData === 'object') {
        if (Array.isArray((managementData as any).items)) {
            savedItemsList = (managementData as any).items;
        } else if ((managementData as any).items && typeof (managementData as any).items === 'object') {
            savedItemsList = Object.entries((managementData as any).items).map(([k, v]: [string, any]) => ({
                key: k,
                order: typeof v?.order === 'number' ? v.order : 9999,
                visible: v?.visible !== false,
                labelAr: v?.labelAr || v?.label,
                labelEn: v?.labelEn || v?.label,
            }));
        } else if (Array.isArray((managementData as any).settings)) {
            savedItemsList = (managementData as any).settings;
        } else if (Array.isArray((managementData as any).settings?.items)) {
            savedItemsList = (managementData as any).settings.items;
        }

        if ((managementData as any).labels && typeof (managementData as any).labels === 'object') {
            for (const [k, v] of Object.entries((managementData as any).labels)) {
                if (typeof v === 'string') labelsMap.set(k.trim().toLowerCase(), v.trim());
            }
        }

        if ((managementData as any).apps && typeof (managementData as any).apps === 'object') {
            for (const [k, v] of Object.entries((managementData as any).apps)) {
                const cName = (v as any)?.customName || (v as any)?.name;
                if (cName) appCustomNamesMap.set(k.trim().toLowerCase(), String(cName).trim());
            }
        }
    }

    // Also look up app customName from user company apps
    const userCompanyApps = (user?.company as any)?.companyApps || (user?.company as any)?.apps || (user as any)?.installedApps || [];
    if (Array.isArray(userCompanyApps)) {
        userCompanyApps.forEach((ca: any) => {
            if (ca && ca.customName) {
                const cName = String(ca.customName).trim();
                if (ca.appId) appCustomNamesMap.set(String(ca.appId).toLowerCase(), cName);
                if (ca.app?.slug) appCustomNamesMap.set(String(ca.app.slug).toLowerCase(), cName);
                if (ca.slug) appCustomNamesMap.set(String(ca.slug).toLowerCase(), cName);
                if (ca.id) appCustomNamesMap.set(String(ca.id).toLowerCase(), cName);
            }
        });
    }

    const permissionFilteredSections = sections.filter(section => hasPermissionAccessForSection(user, section.id));

    // Priority 1: Saved sidebar customization items (task 83c205dc)
    if ((savedItemsList && savedItemsList.length > 0) || labelsMap.size > 0 || appCustomNamesMap.size > 0) {
        const entryMap = new Map<string, SavedSidebarCustomItem>();
        if (savedItemsList) {
            savedItemsList.forEach((entry, idx) => {
                if (!entry || typeof entry.key !== 'string') return;
                const normalized = entry.key.trim().toLowerCase();
                const itemEntry = { ...entry, order: typeof entry.order === 'number' ? entry.order : idx };
                entryMap.set(normalized, itemEntry);
                if (normalized.startsWith('/')) {
                    entryMap.set(normalized.replace(/^\//, ''), itemEntry);
                } else {
                    entryMap.set(`/${normalized}`, itemEntry);
                }
            });
        }

        // Common key aliases
        if (entryMap.has('dashboard') && !entryMap.has('main')) {
            entryMap.set('main', entryMap.get('dashboard')!);
        }
        if (entryMap.has('main') && !entryMap.has('dashboard')) {
            entryMap.set('dashboard', entryMap.get('main')!);
        }
        if (entryMap.has('storefront') && !entryMap.has('storefront-design')) {
            entryMap.set('storefront-design', entryMap.get('storefront')!);
        }
        if (entryMap.has('storefront-design') && !entryMap.has('storefront')) {
            entryMap.set('storefront', entryMap.get('storefront-design')!);
        }
        if (entryMap.has('inbox') && !entryMap.has('unified-inbox-section')) {
            entryMap.set('unified-inbox-section', entryMap.get('inbox')!);
        }
        if (entryMap.has('unified-inbox-section') && !entryMap.has('inbox')) {
            entryMap.set('inbox', entryMap.get('unified-inbox-section')!);
        }
        if (entryMap.has('analytics') && !entryMap.has('orders-analytics')) {
            entryMap.set('orders-analytics', entryMap.get('analytics')!);
        }
        if (entryMap.has('orders-analytics') && !entryMap.has('analytics')) {
            entryMap.set('analytics', entryMap.get('orders-analytics')!);
        }

        const isSuperOrAdmin = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'].includes(user?.role || '');
        const userPerms = user?.permissions || [];

        const hasCoreSections = Array.from(entryMap.keys()).some((k) => CORE_TOP_SECTION_KEYS.has(k));
        const resolveSavedSectionEntry = (sectionKey: string): SavedSidebarCustomItem | undefined => {
            const entry = entryMap.get(sectionKey);
            if (!entry) return undefined;
            if (sectionKey === 'settings') {
                const ar = (entry.labelAr || '').trim();
                const en = (entry.labelEn || '').trim();
                if (EDUCATION_COLLISION_LABELS.has(ar) || EDUCATION_COLLISION_LABELS.has(en) || !hasCoreSections) {
                    return undefined;
                }
            }
            return entry;
        };

        const sectionOrders = computeAnchoredSectionOrders(permissionFilteredSections, (section) => {
            const saved = resolveSavedSectionEntry(section.id.toLowerCase());
            return saved !== undefined && typeof saved.order === 'number' ? saved.order : undefined;
        });

        return permissionFilteredSections
            .map((section, secIdx) => {
                const sectionKey = section.id.toLowerCase();
                const savedSec = resolveSavedSectionEntry(sectionKey);
                let customTitle = section.title;
                let sectionHidden = section.hidden === true;
                const sectionOrder = sectionOrders.get(section.id) ?? secIdx;

                const isEduAuthoritative = Boolean(
                    sectionKey === 'education' &&
                    educationSettings &&
                    (educationSettings.systemTitle ||
                        educationSettings.systemTitleEn ||
                        (Array.isArray(educationSettings.tabs) && educationSettings.tabs.length > 0))
                );

                // 1. Check direct label or app customName (unless educationSettings is authoritative)
                if (!isEduAuthoritative) {
                    const sectionSlugs = resolveSectionAppSlugs(section.id);
                    for (const slug of sectionSlugs) {
                        const mappedName = appCustomNamesMap.get(slug.toLowerCase());
                        if (mappedName && !(isEn && /[\u0600-\u06FF]/.test(mappedName))) {
                            customTitle = mappedName;
                            break;
                        }
                    }
                    if (labelsMap.has(sectionKey)) {
                        customTitle = labelsMap.get(sectionKey)!;
                    }
                }

                if (savedSec) {
                    if (!isEduAuthoritative) {
                        const customLabel = isEn
                            ? (savedSec.labelEn || savedSec.labelAr)
                            : (savedSec.labelAr || savedSec.labelEn);
                        if (customLabel) {
                            if (customLabel === 'إعدادات وتخصيص السكاشن' || customLabel === 'Sections & System Settings') {
                                customTitle = isEn ? 'Education Settings' : (sectionKey === 'settings' ? 'الإعدادات' : 'إعدادات النظام');
                            } else {
                                customTitle = customLabel;
                            }
                        }
                    }
                    if (savedSec.visible === false && !LOCKED_SIDEBAR_KEYS.has(sectionKey)) {
                        sectionHidden = true;
                    } else if (savedSec.visible === true && !section.hidden) {
                        sectionHidden = false;
                    }
                }

                const hasAuthoritativeEduTabs = Boolean(
                    isEduAuthoritative &&
                    Array.isArray(educationSettings?.tabs) &&
                    educationSettings!.tabs!.length > 0
                );

                const updatedItems = section.items
                    .map((item, itemIdx) => {
                        const itemRoleAccess = hasRoleAccess(user?.role, item.requiredRoles);
                        const itemPermissionAccess = isSuperOrAdmin || !item.requiredPermissions || item.requiredPermissions.length === 0 ||
                            userPerms.some(p => item.requiredPermissions!.includes(p));
                        const itemAccess = itemRoleAccess && itemPermissionAccess;

                        if (hasAuthoritativeEduTabs) {
                            return {
                                ...item,
                                hidden: !itemAccess || item.hidden === true,
                                _order: typeof (item as { _order?: number })._order === 'number'
                                    ? (item as { _order?: number })._order!
                                    : itemIdx,
                            };
                        }

                        const itemKey = (item.itemId || getItemId(item) || item.to.replace(/^\//, '')).toLowerCase();
                        const savedItem = entryMap.get(itemKey) || entryMap.get(item.to.toLowerCase());

                        let customItemLabel = item.label;
                        // Security first: if no permission/role access, item is strictly hidden
                        let itemHidden = !itemAccess || item.hidden === true;
                        const itemOrder = savedItem !== undefined ? savedItem.order : 9999 + itemIdx;

                        if (appCustomNamesMap.has(itemKey)) {
                            const mappedItemName = appCustomNamesMap.get(itemKey)!;
                            if (!(isEn && /[\u0600-\u06FF]/.test(mappedItemName))) {
                                customItemLabel = mappedItemName;
                            }
                        }
                        if (labelsMap.has(itemKey)) {
                            customItemLabel = labelsMap.get(itemKey)!;
                        }

                        if (savedItem) {
                            const customLabel = isEn
                                ? (savedItem.labelEn || savedItem.labelAr)
                                : (savedItem.labelAr || savedItem.labelEn);
                            if (customLabel) {
                                if (customLabel === 'إعدادات وتخصيص السكاشن' || customLabel === 'Sections & System Settings') {
                                    customItemLabel = isEn ? 'Education Settings' : 'إعدادات النظام';
                                } else {
                                    customItemLabel = customLabel;
                                }
                            }
                            const isLocked = LOCKED_SIDEBAR_KEYS.has(itemKey) || LOCKED_SIDEBAR_KEYS.has(item.to.toLowerCase());
                            if (savedItem.visible === false && !isLocked) {
                                itemHidden = true;
                            } else if (
                                savedItem.visible === true &&
                                itemAccess &&
                                (!item.hidden || itemKey === 'education-subjects' || itemKey === 'education-demo-day')
                            ) {
                                itemHidden = false;
                            }
                        }

                        // Security guarantee: never unhide if access is denied
                        if (!itemAccess) {
                            itemHidden = true;
                        }

                        const filteredChildren = filterChildItems(item.children, user?.role, userPerms);

                        return {
                            ...item,
                            label: customItemLabel,
                            hidden: itemHidden,
                            ...(filteredChildren ? { children: filteredChildren } : { children: undefined }),
                            _order: itemOrder,
                        };
                    })
                    .sort((a: any, b: any) => (a._order ?? 0) - (b._order ?? 0));

                return {
                    ...section,
                    title: customTitle,
                    hidden: sectionHidden,
                    items: updatedItems,
                    _order: sectionOrder,
                };
            })
            .sort((a: any, b: any) => (a._order ?? 0) - (b._order ?? 0));
    }

    const dbSections = (managementData as SidebarManagementData)?.sections;
    const userSections = userSettings?.enabled ? userSettings.sections : undefined;

    if ((!dbSections || Object.keys(dbSections).length === 0) && (!userSections || Object.keys(userSections).length === 0)) {
        return permissionFilteredSections.map(section => ({
            ...section,
            items: section.items.map(item => {
                const isSuperOrAdmin = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'].includes(user?.role || '');
                const userPerms = user?.permissions || [];
                const itemRoleAccess = hasRoleAccess(user?.role, item.requiredRoles);
                const itemPermissionAccess = isSuperOrAdmin || !item.requiredPermissions || item.requiredPermissions.length === 0 ||
                    userPerms.some(p => item.requiredPermissions!.includes(p));
                const filteredChildren = filterChildItems(item.children, user?.role, userPerms);
                return {
                    ...item,
                    hidden: !(itemRoleAccess && itemPermissionAccess) || item.hidden === true,
                    ...(filteredChildren ? { children: filteredChildren } : { children: undefined }),
                };
            })
        }));
    }

    const hasCoreDbSections = Object.keys(dbSections || {}).some((k) => CORE_TOP_SECTION_KEYS.has(k.toLowerCase())) ||
        Object.keys(userSections || {}).some((k) => CORE_TOP_SECTION_KEYS.has(k.toLowerCase()));

    const sectionOrders = computeAnchoredSectionOrders(permissionFilteredSections, (section) => {
        const userOrder = userSections?.[section.id]?.order;
        const dbOrder = dbSections?.[section.id]?.order;
        const explicit = userOrder ?? dbOrder;
        if (section.id === 'settings' && !hasCoreDbSections) return undefined;
        return typeof explicit === 'number' ? explicit : undefined;
    });

    return permissionFilteredSections
        .map((section) => {
            const dbSection = dbSections?.[section.id];
            const userSection = userSections?.[section.id];
            return mergeSectionOverrides(section, dbSection, userSection, userRole, user?.permissions);
        })
        .sort((a, b) => (sectionOrders.get(a.id) ?? 0) - (sectionOrders.get(b.id) ?? 0));
};

/**
 * Adapter: maps Super Admin menu groups into SidebarSections.
 * Used for the unified shell platform navigation (ARCH-1B).
 */
export function mapSuperAdminGroupsToSidebarSections(
    groups: SuperAdminMenuGroup[]
): SidebarSection[] {
    return groups.map((group) => ({
        id: `platform-${group.id}`,
        title: group.title,
        icon: group.icon,
        requiredRoles: ['SUPER_ADMIN'],
        items: group.items.map((i) => ({
            to: i.path,
            icon: i.icon,
            label: i.text,
            groupLabel: i.groupLabel,
            keywords: i.keywords,
            requiredRoles: ['SUPER_ADMIN'],
        })),
    }));
}

export const getSidebarConfig = (
    t: (key: string) => string,
    user: SidebarUser,
    sidebarManagementData?: SidebarManagementData,
    userSidebarSettings?: { enabled: boolean; sections: Record<string, SidebarSectionSettings> },
    assignedApps?: string[],
    educationSettings?: EducationSettingsData | null,
): SidebarSection[] => {
    const savedLang = typeof window !== 'undefined' && typeof localStorage !== 'undefined' ? localStorage.getItem('language') : null;
    const docLang = typeof document !== 'undefined' ? document.documentElement.lang : null;
    const isExplicitAr = savedLang === 'ar' || docLang === 'ar';

    const isEn = !isExplicitAr && Boolean(
        savedLang === 'en' ||
        docLang === 'en' ||
        (typeof t === 'function' && t('sidebar.marketingSection') === 'Marketing & Advertising')
    );

    const debugWindow =
        typeof window !== 'undefined'
            ? (window as Window & { debugSidebar?: boolean; debug?: boolean })
            : undefined;
    const shouldDebugSidebar =
        import.meta.env?.DEV &&
        ((debugWindow?.debugSidebar === true) || (debugWindow?.debug === true));

    // 🔍 DEBUG: Track user role for sidebar visibility
    if (shouldDebugSidebar) {
        console.log('🔍 [SIDEBAR] getSidebarConfig called with user:', {
            role: user?.role,
            email: user?.email,
            id: user?.id,
        });
    }

    const currentCompany = user?.companies?.find((c) => c.isCurrent) || user?.company;
    const activeApps = currentCompany?.activeApps || [];
    const rawInstalled = (currentCompany as any)?.installedApps || [];
    const cancelledSlugs = new Set<string>(
        (Array.isArray(rawInstalled)
            ? rawInstalled
                .filter((a: any) => String(typeof a === 'object' ? a?.status : '').toUpperCase() === 'CANCELLED')
                .map((a: any) => String(typeof a === 'string' ? a : a?.slug || a?.app?.slug || '').trim().toLowerCase())
            : []
        ).filter(Boolean)
    );
    const installedApps = Array.isArray(rawInstalled)
        ? rawInstalled.filter((a: any) => String(typeof a === 'object' ? a?.status : '').toUpperCase() !== 'CANCELLED')
        : [];
    const rawInstalledSlugs: string[] = (
        (currentCompany as any)?.installedAppSlugs ||
        (Array.isArray(installedApps)
            ? installedApps.map((a: any) => typeof a === 'string' ? a : a?.slug || a?.app?.slug)
            : []) ||
        activeApps
    );
    const installedAppSlugs: string[] = (Array.isArray(rawInstalledSlugs) ? rawInstalledSlugs : [])
        .filter(Boolean)
        .map((s: string) => String(s).trim().toLowerCase())
        .filter((s: string) => !cancelledSlugs.has(s));

    if (shouldDebugSidebar) {
        console.log('🔍 [SIDEBAR-DEBUG] Current Company:', currentCompany?.name);
        console.log('🔍 [SIDEBAR-DEBUG] Active Apps Count:', activeApps?.length);
        console.log('🔍 [SIDEBAR-DEBUG] Active Apps List:', activeApps);
        console.log('🔍 [SIDEBAR-DEBUG] Installed App Slugs:', installedAppSlugs);
    }

    const FEATURE_FLAG_MAP: Record<string, boolean | undefined> = {
        aiToolsEnabled: currentCompany?.aiToolsEnabled === true,
    };
    const isFeatureEnabled = (key: string): boolean => FEATURE_FLAG_MAP[key] === true;

    const isAppActive = (slug: string) => {
        if (!slug || !Array.isArray(activeApps)) return false;
        const targetSlug = slug.trim().toLowerCase();
        return activeApps.some(a => {
            if (typeof a === 'string') return a.trim().toLowerCase() === targetSlug;
            if (a && typeof a === 'object') {
                const obj = a as { slug?: string; app?: { slug?: string } };
                if (typeof obj.slug === 'string' && obj.slug.trim().toLowerCase() === targetSlug) return true;
                if (obj.app && typeof obj.app.slug === 'string' && obj.app.slug.trim().toLowerCase() === targetSlug) return true;
            }
            return false;
        });
    };
    const isAnyAppActive = (slugs: string[]) => slugs.some((slug) => isAppActive(slug));

    const isAppInstalled = (slug: string) => {
        if (!slug) return false;
        const targetSlug = slug.trim().toLowerCase();
        if (installedAppSlugs.includes(targetSlug)) return true;
        return isAppActive(slug);
    };
    const isAnyAppInstalled = (slugs: string[]) => slugs.some((slug) => isAppInstalled(slug));

    const isStoreActive = () => isAnyAppActive([...STORE_APP_SLUGS]);
    const hasMultipleCompanies = (user?.companies?.length ?? 0) > 1;
    const canManageTaskIntegrations = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER'].includes(user?.role || '');
    const isRadiologyManager = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER', 'MANAGER'].includes(user?.role || '');
    const financialsHidden = user?.canViewFinancials === false;
    const trackingHidden = !companyAccess(user).canManageTracking;
    const isEducationOnlyCompany = isAppActive('education-app') && !isAppActive('order-core') && !isStoreActive();

    if (user?.role === 'MERCHANT') {
        return [
            {
                id: 'merchant-portal',
                title: t('sidebar.merchantPortalSection'),
                icon: Store,
                items: [
                    { to: '/merchant-portal', icon: BarChart3, label: t('sidebar.merchantPortal') },
                    { to: '/products', icon: ShoppingBag, label: t('sidebar.merchantProducts') },
                    { to: '/inventory', icon: Box, label: t('sidebar.inventory') },
                    { to: '/orders', icon: Archive, label: t('sidebar.merchantOrders') },
                    { to: '/merchant-portal/commissions', icon: Banknote, label: t('sidebar.merchantCommissions') },
                ],
            },
            {
                id: 'merchant-account',
                title: t('sidebar.myAccountSection'),
                icon: CircleUser,
                items: [
                    { to: '/profile', icon: CircleUser, label: t('sidebar.myProfile') },
                ],
            },
        ];
    }

    if (user?.role === 'AFFILIATE') {
        const affiliateProfile = user.affiliate;
        const canCreateOrdersForOthers = affiliateProfile?.canCreateOrdersForOthers !== false;
        const canViewCustomerData = affiliateProfile?.canViewCustomerData !== false;
        const affiliateItems = [
            { to: '/affiliates/dashboard', icon: BarChart3, label: t('dashboard.title') },
            { to: '/affiliates/orders', icon: Archive, label: t('sidebar.myOrders') },
            ...(canCreateOrdersForOthers
                ? [{ to: '/affiliates/orders/create', icon: SquarePen, label: t('sidebar.affiliateCreateOrder') }]
                : []),
            ...(canViewCustomerData
                ? [{ to: '/affiliates/customers', icon: Users, label: t('sidebar.customers') }]
                : []),
            { to: '/affiliates/referrals', icon: TrendingUp, label: t('sidebar.referrals') },
            { to: '/affiliates/commission', icon: Banknote, label: t('sidebar.commissions') },
        ];

        return [
            {
                id: 'affiliate-portal',
                title: t('sidebar.affiliateSection'),
                icon: DollarSign,
                items: affiliateItems,
            },
            {
                id: 'affiliate-account',
                title: t('sidebar.myAccountSection'),
                icon: CircleUser,
                items: [
                    { to: '/profile', icon: CircleUser, label: t('sidebar.myProfile') },
                ],
            },
        ];
    }

    // 🩺 قصر القائمة الجانبية لفني معمل الأسنان على ما يخصه فقط (Bench, Barcode, Wage, Profile)
    // 🛡️ لا يطبق إطلاقاً على مالكي الشركات أو المديرين (OWNER, COMPANY_ADMIN, SUPER_ADMIN)
    const isPlatformOwnerOrAdmin = ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'].includes(user?.role || '');

    const isTechFromStorage = !isPlatformOwnerOrAdmin && typeof window !== 'undefined' && (() => {
        try {
            const raw = localStorage.getItem('user');
            if (raw) {
                const parsed = JSON.parse(raw);
                // تحقق دقيق: يجب أن يطابق معرف المستخدم الحالي لضمان عدم تسريب بيانات جلسات سابقة
                if (parsed?.id && user?.id && parsed.id === user.id) {
                    if (parsed?.isDentalTechnician === true || parsed?.dentalRole === 'TECHNICIAN') return true;
                }
            }
        } catch { return false; }
        return false;
    })();

    const isTechnicianOnlyUser = !isPlatformOwnerOrAdmin && (
        user?.isDentalTechnician === true ||
        user?.dentalRole === 'TECHNICIAN' ||
        isTechFromStorage
    );

    if (isTechnicianOnlyUser) {
        return [
            {
                id: 'dental-technician-portal',
                title: isEn ? 'Dental Lab Station' : t('sidebar.dentalLabTechnicianModule', 'محطة عمل الفني'),
                icon: Stethoscope,
                items: [
                    { to: '/dental-lab', icon: ListChecks, label: isEn ? 'My Cases & Bench' : t('sidebar.dentalLabMyCases', 'حالاتي ومحطة الإنتاج') },
                    { to: '/dental-lab/kiosk', icon: ScanLine, label: isEn ? 'Barcode Scanner' : t('sidebar.dentalLabKiosk', 'ماسح الباركود السريع') },
                    { to: '/dental-lab/my-wage', icon: Wallet, label: isEn ? 'My Wage & Ledger' : t('sidebar.dentalLabMyWage', 'مستحقاتي وسجل الصرف') },
                    { to: '/dental-lab/notifications', icon: Bell, label: isEn ? 'My Alerts & Overdue' : t('sidebar.dentalLabNotifications', 'إشعاراتي وتنبيهات العمل') },
                    { to: '/dental-lab/reports', icon: BarChart3, label: isEn ? 'Productivity Report' : t('sidebar.dentalLabReports', 'تقرير الإنتاجية والأداء') },
                ],
            },
        ];
    }

    if (shouldDebugSidebar) {
        console.log('🔍 [SIDEBAR] Full user object:', user);
        console.log('🔍 [SIDEBAR] Company data:', user?.company);
    }

    const isAffiliateDemoCompany = currentCompany?.sidebarLayout === 'affiliate-demo';
    const isCompanyOperator = ['OWNER', 'COMPANY_ADMIN'].includes(user?.role || '');

    if (isAffiliateDemoCompany && isCompanyOperator) {
        return [
            {
                id: 'main',
                title: t('sidebar.mainSection'),
                icon: BarChart3,
                items: [
                    { to: '/company-dashboard', icon: BarChart3, label: t('sidebar.dashboard') },
                    { to: '/my-companies/links', icon: Building, label: t('sidebar.companyLinks') },
                ],
            },
            {
                id: 'storefront-design',
                title: t('sidebar.storefrontSection'),
                icon: Palette,
                items: [
                    {
                        to: '/shop',
                        icon: Store,
                        label: t('sidebar.visitStore'),
                        external: true,
                    },
                    { to: '/settings/store-pages', icon: FileText, label: t('sidebar.storePages') },
                    { to: '/settings/store?tab=branches', icon: Store, label: t('sidebar.storeSettings') },
                    { to: '/settings/storefront/editor', icon: Sparkles, label: t('sidebar.storefrontStudio') },
                    { to: '/settings/store-payment-offers', icon: BadgePercent, label: t('sidebar.paymentOffers') },
                ],
            },
            {
                id: 'affiliate',
                title: t('sidebar.affiliateSection'),
                icon: DollarSign,
                items: [
                    { to: '/affiliates/management', icon: Users, label: t('sidebar.affiliateManagement') },
                    { to: '/affiliates/quick-actions', icon: Zap, label: t('sidebar.quickActions') },
                    { to: '/merchants', icon: Store, label: t('sidebar.merchants') },
                    { to: '/platform/commissions', icon: DollarSign, label: t('sidebar.commissions') },
                    { to: '/affiliates/settings', icon: Cog, label: t('sidebar.affiliateSettings') },
                ],
            },
            {
                id: 'products',
                title: t('sidebar.productsSection'),
                icon: ShoppingBag,
                items: [
                    { to: '/products', icon: ShoppingBag, label: t('sidebar.products') },
                    { to: '/products/products-availability', icon: Table2, label: t('sidebar.productsAvailability'), requiredPermissions: ['products.view'] },
                ],
            },
            {
                id: 'procurement',
                title: t('sidebar.procurement'),
                icon: ClipboardList,
                items: [
                    { to: '/procurement/dashboard', icon: BarChart3, label: t('dashboard.title') },
                    { to: '/procurement/suppliers', icon: Users, label: t('sidebar.suppliers') },
                    { to: '/procurement/purchase-orders', icon: FileText, label: t('sidebar.purchaseOrders') },
                    { to: '/procurement/purchase-invoices', icon: ClipboardCheck, label: t('sidebar.purchaseInvoices') },
                    { to: '/procurement/supplier-payments', icon: Banknote, label: t('sidebar.supplierPayments') },
                    { to: '/procurement/reports', icon: FileBarChart, label: isEn ? 'Procurement Reports' : 'تقارير المشتريات' },
                    { to: '/procurement/settings', icon: Printer, label: isEn ? 'Invoice & Order Templates' : 'قوالب الفواتير والطباعة' },
                ],
                hidden: !isAnyAppActive(['procurement-pro', 'store-pro']),
            },
            {
                id: 'cafe',
                title: 'الكافيه والمطعم',
                icon: Coffee,
                items: [
                    { to: '/cafe/recipes', icon: FlaskConical, label: 'معايير الرسيبي' },
                    { to: '/cafe/audits', icon: ClipboardCheck, label: 'جلسات الجرد' },
                    { to: '/cafe/modifiers', icon: Sliders, label: 'خيارات المشروبات' },
                    { to: '/cafe/waste', icon: Trash2, label: 'هدر وتالف البار' },
                    { to: '/pos', icon: CreditCard, label: 'نقطة البيع POS' },
                ],
                hidden: !isAnyAppActive(['cafe-restaurant-pro']),
            },
            {
                id: 'orders',
                title: t('sidebar.ordersSection'),
                icon: Archive,
                items: [
                    { to: '/orders', icon: Archive, label: t('sidebar.orders') },
                    { to: '/orders/manual', icon: SquarePen, label: t('sidebar.manualOrder'), hidden: !isAnyAppActive(['manual-orders-pro', 'store-pro']) },
                    { to: '/orders/analytics', icon: BarChart3, label: t('sidebar.orderAnalytics') },
                ],
            },
            {
                id: 'customers',
                title: t('sidebar.customers'),
                icon: Users,
                items: [
                    { to: '/customers', icon: Users, label: t('sidebar.customers') },
                    { to: '/leads', icon: UserPlus, label: t('sidebar.leads') },
                    { to: '/leads/follow-ups', icon: ListChecks, label: 'متابعات الليدز' },
                    { to: '/leads/pipeline', icon: Columns3, label: 'كانبان الليدز' },
                ],
            },
            {
                id: 'marketplace',
                title: t('sidebar.marketplace'),
                icon: Box,
                items: [
                    { to: '/marketplace', icon: Box, label: isEn ? 'App Marketplace' : 'متجر التطبيقات' },
                    { to: '/my-apps', icon: Grid3x3, label: t('sidebar.myApps') },
                    { to: '/marketplace/history', icon: History, label: isEn ? 'Apps Activity Log' : 'سجل التطبيقات' },
                    { to: '/marketplace/downloads', icon: Monitor, label: isEn ? 'Device & Mobile Apps' : 'تطبيقات الأجهزة والموبايل' },
                    { to: '/marketplace/bundles', icon: Gift, label: t('sidebar.browseBundles') },
                    { to: '/payments', icon: Wallet, label: t('sidebar.myPayments') },

                    { to: '/subscription/pricing', icon: ClipboardList, label: t('sidebar.appPricingSheet') },
                ],
            },
            {
                id: 'company',
                title: t('sidebar.companyManagementSection'),
                icon: Users,
                items: [
                    { to: '/settings/company', icon: Settings, label: t('sidebar.companySettings') },
                    { to: '/settings/agency-partnership', icon: ShieldCheck, label: isEn ? 'Agency Partnerships' : 'طلبات الشراكة والوكالات' },
                    { to: '/users', icon: Users, label: t('sidebar.usersManagement') },
                    { to: '/roles', icon: Key, label: t('sidebar.rolesManagement') },
                    { to: '/profile', icon: CircleUser, label: t('sidebar.myProfile') },
                ],
            },
        ];
    }

    const sidebarConfig = [
        // 1️⃣ الرئيسية
        {
            id: 'main',
            title: t('sidebar.mainSection'),
            icon: BarChart3,
            items: [
                { to: '/company-dashboard', icon: BarChart3, label: t('sidebar.dashboard') },
                { to: '/app-explanations', icon: HelpCircle, label: t('sidebar.platformExplanations', 'شرح المنصة') },
            ],
            hidden: user?.role === 'AFFILIATE'
        },
        
        // The work pages with every company the person works in
        {
            id: 'my-work',
            title: isEn ? 'My Work' : 'شغلي في كل الشركات',
            icon: Layers,
            items: [
                { to: '/unified-inbox', icon: MessageSquare, label: t('sidebar.unifiedInbox') },
                { to: '/facebook-inbox', icon: FacebookIcon, label: t('sidebar.facebookInbox') },
                { to: '/instagram-inbox', icon: InstagramIcon, label: t('sidebar.instagramInbox') },
                { to: '/whatsapp', icon: WhatsAppIcon, label: t('sidebar.whatsapp') },
                { to: '/unified-comments', icon: MessageSquare, label: t('sidebar.unifiedComments') },
                { to: '/orders', icon: Archive, label: t('sidebar.orders') },
                { to: '/tasks', icon: CheckCircle2, label: t('sidebar.tasks') },
                { to: '/admin/agent-approvals', icon: ListChecks, label: isEn ? 'Agent Approvals' : 'موافقات الوكلاء' },
            ].map((item) => ({ ...item, hidden: !workPages(user?.companies).find(({ to }) => to === item.to)?.open })),
            hidden: !hasMultipleCompanies
        },

        // 1️⃣.1 أقسام إدارة المنصة (للسوبر أدمن - الشل الموحد ARCH-1B)
        ...(user?.role === 'SUPER_ADMIN'
            ? mapSuperAdminGroupsToSidebarSections(getSuperAdminMenuGroups(t))
            : []),

        // 1.5 الإنبوكس الموحد
        {
            id: 'unified-inbox-section',
            title: t('sidebar.unifiedInbox'),
            icon: MessageSquare,
            items: [
                { to: '/unified-inbox', icon: MessageSquare, label: t('sidebar.unifiedInbox') },
                { to: '/unified-inbox/connections', icon: Link, label: t('sidebar.platformConnections') },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAppInstalled('unified-inbox')
        },

        // 1.5.1 المحتوى والنشر (قسم تنظيمي — مرحلة انتقالية)
        {
            id: 'content-publishing',
            title: isEn ? 'Content & Publishing' : 'المحتوى والنشر',
            icon: Send,
            items: [
                { to: '/publishing', icon: Send, label: isEn ? 'Publishing Hub' : 'لوحة النشر' },
                { to: '/publishing/calendar', icon: CalendarDays, label: isEn ? 'Content Calendar' : 'تقويم المحتوى' },
                { to: '/publishing/library', icon: Image, label: isEn ? 'Media Library' : 'مكتبة الوسائط' },
                { to: '/publishing/analytics', icon: BarChart3, label: isEn ? 'Content Analytics' : 'تحليلات المحتوى' },
                { to: '/publishing/interactions', icon: MessageSquare, label: isEn ? 'Interaction Automation' : 'أتمتة التفاعل' },
                { to: '/publishing/templates', icon: FileText, label: isEn ? 'Templates & Signatures' : 'القوالب والتوقيعات' },
                { to: '/publishing/channels', icon: Key, label: isEn ? 'Channels & Readiness' : 'ربط القنوات والجاهزية' },
                { to: '/youtube/publish', icon: Clapperboard, label: isEn ? 'YouTube Publish (Advanced)' : 'نشر يوتيوب (متقدم)', hidden: !isAppActive('youtube-publish') },
                { to: '/facebook/create-post', icon: FacebookIcon, label: isEn ? 'Facebook Publish (Advanced)' : 'نشر فيسبوك (متقدم)', hidden: !isAnyAppActive(['facebook-pages-connect', 'crm-basic']) },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive([
                'facebook-pages-connect',
                'instagram-business',
                'tiktok-integrations',
                'youtube-publish',
                'crm-basic',
            ])
        },

        // 1️⃣.6 العميل الذكي AI (للأدمن والمالك - عند تفعيل ai-chat-basic)
        ...((user?.role === 'SUPER_ADMIN' || user?.role === 'COMPANY_ADMIN' || user?.role === 'OWNER') && isAppActive('ai-chat-basic') ? [{
            id: 'ai-operator',
            title: t('sidebar.aiOperatorSection'),
            icon: Sparkles,
            items: [
                { to: '/admin/ai-credits', icon: Coins, label: isEn ? 'AI Credits & Top-Up' : 'رصيد وكريدت الذكاء الاصطناعي' },
                { to: '/admin/agent-profiles', icon: Users, label: t('sidebar.agentProfiles') },
                { to: '/admin/team-room', icon: GitBranch, label: isEn ? 'Team Room' : 'غرفة الفريق' },
                { to: '/admin/agent-approvals', icon: ShieldCheck, label: isEn ? 'Agent Approvals & Trust' : 'موافقات الوكلاء وسياسات الثقة' },
                { to: '/admin/ai-scheduler', icon: Clock, label: isEn ? 'AI Scheduler & Triggers' : 'الجدولة ومحفزات الأحداث' },
                { to: '/admin/ai-catalog', icon: ShoppingBag, label: t('sidebar.aiCatalog') },
                { to: '/admin/ai-knowledge-questions', icon: Lightbulb, label: t('sidebar.aiKnowledgeQuestions') },
                { to: '/admin/ai-hub?tab=coverage', icon: Grid3x3, label: t('aiHub.tabs.coverage'), hidden: user?.role === 'SUPER_ADMIN' },
                { to: '/admin/ai-hub?tab=handover', icon: BellRing, label: t('sidebar.aiHandover', 'التصعيد والمتابعة'), requiredPermissions: [] },
                { to: '/admin/ai-hub?tab=routing', icon: RefreshCcw, label: t('sidebar.channelRouting') },
                { to: '/admin/ai-hub?tab=ignoreList', icon: Ban, label: t('sidebar.aiIgnoreList') },
                { to: '/admin/ai-hub?tab=skills', icon: Palette, label: t('sidebar.aiAgentSkills'), hidden: user?.role === 'SUPER_ADMIN' || !isFeatureEnabled('aiToolsEnabled') },
                { to: '/admin/ai-hub?tab=tools', icon: Wrench, label: t('sidebar.aiAgentTools'), hidden: user?.role === 'SUPER_ADMIN' || !isFeatureEnabled('aiToolsEnabled') },
                { to: '/admin/ai-hub?tab=incidents', icon: ShieldAlert, label: isEn ? 'AI Tool Incidents' : 'رصد أعطال الأدوات', hidden: user?.role === 'SUPER_ADMIN' || !isFeatureEnabled('aiToolsEnabled') },
            ]
        }] : []),

        // 2️⃣ فيسبوك
        {
          id: 'facebook',
          title: t('sidebar.facebookSection'),
          icon: FacebookIcon,
            items: [
                { to: '/facebook-inbox', icon: MessageSquare, label: t('sidebar.facebookInbox') },
                { to: '/facebook/insights', icon: BarChart3, label: t('sidebar.facebookPageInsights') },
                { to: '/unified-comments', icon: MessageSquare, label: t('sidebar.unifiedComments') },
                { to: '/employee-stats', icon: BarChart3, label: t('sidebar.employeeStats') },
                { to: '/sent-messages-stats', icon: BarChart3, label: t('sidebar.sentMessagesStats') },
                { to: '/settings/facebook-oauth', icon: MessageSquare, label: t('sidebar.facebookConnect') },
                { to: '/settings/facebook-blocked', icon: Ban, label: t('sidebar.facebookBlocked') },
                { to: '/settings/smart-replies', icon: MessageSquare, label: t('sidebar.smartReplies') },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['facebook-pages-connect', 'crm-basic', 'facebook-ads-pro']),
        },

        // 2️⃣.1 إنستجرام
        {
          id: 'instagram',
          title: t('sidebar.instagramSection'),
          icon: InstagramIcon,
            items: [
                { to: '/instagram-inbox', icon: MessageSquare, label: t('sidebar.instagramInbox') },
                { to: '/settings/instagram', icon: Cog, label: t('sidebar.instagramSettings') },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['instagram-business', 'crm-basic']),
        },

        // 2️⃣.5 واتساب
        {
          id: 'whatsapp',
          title: t('sidebar.whatsappSection'),
          icon: WhatsAppIcon,
            items: [
                { to: '/whatsapp', icon: MessageSquare, label: t('sidebar.whatsapp'), requiredPermissions: ['inbox.view'] },
                { to: '/whatsapp/templates', icon: FileText, label: t('sidebar.whatsappTemplates'), requiredPermissions: ['whatsapp.templates'] },
                { to: '/whatsapp/routing', icon: ArrowLeftRight, label: t('sidebar.whatsappRouting'), requiredPermissions: ['whatsapp.sessions'] },
                { to: '/whatsapp/settings', icon: Cog, label: t('sidebar.whatsappSettings'), requiredPermissions: ['whatsapp.settings'] },
                { to: '/whatsapp/cloud-connect', icon: Globe, label: t('sidebar.whatsappCloudConnect'), requiredPermissions: ['whatsapp.sessions'] },
                { to: '/whatsapp/employee-analytics', icon: BarChart3, label: t('sidebar.whatsappEmployeeAnalytics'), requiredPermissions: ['whatsapp.analytics.view'] },
                { to: '/whatsapp/conversation-analytics', icon: BarChart3, label: t('sidebar.whatsappConversationAnalytics'), requiredPermissions: ['whatsapp.analytics.view'] },
                { to: '/whatsapp/notification-logs', icon: FileBarChart, label: t('sidebar.whatsappNotificationLogs'), requiredPermissions: ['whatsapp.analytics.view'] },
                { to: '/whatsapp/template-costs', icon: Wallet, label: isEn ? 'Template Costs' : 'تكاليف القوالب', requiredPermissions: ['whatsapp.analytics.view'] },
                { to: '/whatsapp/meta-templates', icon: Globe, label: t('sidebar.whatsappMetaTemplates'), requiredPermissions: ['whatsapp.templates'] },
                { to: '/whatsapp/template-broadcast', icon: Megaphone, label: t('sidebar.whatsappTemplateBroadcast'), requiredPermissions: ['whatsapp.broadcast'] },
                { to: '/whatsapp/lead-followup', icon: Zap, label: t('sidebar.whatsappLeadFollowup'), requiredPermissions: ['inbox.view'] },
                { to: '/whatsapp/customer-journey', icon: RefreshCcw, label: t('sidebar.whatsappCustomerJourney'), requiredPermissions: ['inbox.view'] },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAppInstalled('whatsapp-business')
        },

        // ????? ????????? (?????)
        {
          id: 'messaging-automation',
          title: t('sidebar.messagingAutomationSection'),
          icon: Send,
            items: [
                { to: '/automation/bot-studio', icon: Send, label: t('sidebar.botStudio') },
                { to: '/broadcast', icon: Megaphone, label: isEn ? 'Messenger Broadcast' : 'برودكاست ماسنجر', hidden: !isAppActive('crm-basic') },
            ],
            hidden: user?.role === 'AFFILIATE' || (!isAnyAppInstalled(['bot-automation', 'whatsapp-business']) && !isAnyAppActive(['facebook-pages-connect', 'crm-basic']))
        },

        // 2??.6 ????????
        {
          id: 'telegram',
          title: t('sidebar.telegramSection'),
          icon: TelegramIcon,
            items: [
                { to: '/telegram/pro', icon: Send, label: t('sidebar.telegramPro') },
                { to: '/telegram-userbot', icon: CircleUser, label: t('sidebar.telegramUserbot') },
                { to: '/telegram/auto-reply', icon: Zap, label: t('sidebar.autoReply') },
                { to: '/telegram/bulk-messages', icon: Megaphone, label: t('sidebar.bulkMessages') },
                { to: '/telegram/scheduler', icon: Clock, label: t('sidebar.scheduler') },
                { to: '/telegram/campaigns', icon: Megaphone, label: t('sidebar.campaigns') },
                { to: '/telegram/groups', icon: Users, label: t('sidebar.groups') },
                { to: '/settings/telegram', icon: Cog, label: t('sidebar.telegramSettings') },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAppInstalled('telegram-business'),
        },

        // 3️⃣ إدارة الطلبات (قسم مستقل شامل)
        {
            id: 'orders',
            title: t('sidebar.ordersSection'),
            icon: Archive,
            items: [
                {
                    to: '/orders',
                    icon: Archive,
                    label: t('sidebar.orders'),
                    requiredPermissions: ['orders.view', 'orders.workspace.view', 'orders.preparation.view', 'orders.incomplete.view', 'orders.manual.create', 'orders.pos.view', 'orders.bulk-search.view'],
                    children: [
                        { to: '/orders/workspace', label: t('sidebar.agentWorkspace'), requiredPermissions: ['orders.workspace.view'], hidden: !isAppActive('agent-workspace') },
                        { to: '/orders/preparation', label: t('sidebar.orderPreparation'), requiredPermissions: ['orders.preparation.view'] },
                        { to: '/orders/preparation-exits', label: t('sidebar.preparationExits'), requiredPermissions: ['orders.preparation.view'] },
                        { to: '/orders/tickets', label: t('orderTickets.title'), requiredPermissions: ['orders.view'] },
                        { to: '/orders/incomplete', label: t('sidebar.incompleteOrders'), requiredPermissions: ['orders.incomplete.view'] },
                        { to: '/orders/manual', label: t('sidebar.manualOrder'), requiredPermissions: ['orders.manual.create'], hidden: !isAnyAppActive(['manual-orders-pro', 'store-pro']) },
                        { to: '/pos', label: t('sidebar.pos'), requiredPermissions: ['orders.pos.view'], hidden: !isAppActive('pos-pro') },
                        { to: '/bulk-search', label: t('sidebar.bulkSearch'), requiredPermissions: ['orders.bulk-search.view'], hidden: !isAppActive('bulk-search') },
                    ],
                },
                {
                    to: '/orders/activity-log',
                    icon: Clock,
                    label: isEn ? 'Orders Activity & Bulk Ops' : 'سجل النشاط والعمليات الجماعية',
                    requiredPermissions: ['orders.view', 'bulkOrders.view', 'orders.bulk.create', 'orders.status.change', 'orders.quickstatus.view', 'orders.automation.view', 'orders.stats.view', 'orders.status-summary.view'],
                    children: [
                        { to: '/orders/bulk', label: t('sidebar.bulkOrders'), requiredPermissions: ['bulkOrders.view', 'orders.bulk.create'], hidden: !isAppActive('bulk-orders') },
                        { to: '/orders/bulk-status', label: t('sidebar.bulkStatusUpdate'), requiredPermissions: ['orders.status.change'], hidden: !isAppActive('bulk-orders') },
                        { to: '/orders/quick-status', label: t('sidebar.quickStatusChange'), requiredPermissions: ['orders.quickstatus.view'], hidden: !isAppActive('quick-status') },
                        { to: '/orders/automation', label: t('sidebar.orderAutomation'), requiredPermissions: ['orders.automation.view'], hidden: !isAppActive('order-automation') },
                        { to: '/orders/analytics', label: t('sidebar.orderAnalytics'), requiredPermissions: ['orders.stats.view'], hidden: !isAnyAppActive(['analytics-advanced', 'analytics-basic', 'orders-analytics']) },
                        { to: '/analytics/orders/fulfillment-velocity', label: isEn ? 'Fulfillment Velocity & Vintage' : t('sidebar.fulfillmentVelocity', 'سرعة الإنجاز وشحن اليوم'), requiredPermissions: ['orders.stats.view'], hidden: isAnyAppActive(['analytics-advanced', 'analytics-basic', 'orders-analytics']) },
                        { to: '/orders/status-summary', label: t('sidebar.orderStatusSummary'), requiredPermissions: ['orders.status-summary.view'], hidden: !isAppActive('status-summary') },
                    ],
                },
                {
                    to: '/orders/shipments',
                    icon: Truck,
                    label: isEn ? 'Shipments & Carriers' : 'الشحنات وشركات التوصيل',
                    requiredPermissions: ['orders.turbo.view', 'orders.shipping.view'],
                    hidden: !isAnyAppActive(['order-shipping-turbo', 'order-shipping-hub', 'order-shipping-bosta', 'order-shipping-qpexpress', 'commerce-advanced', ...STORE_APP_SLUGS]),
                    children: [
                        { to: '/tickets', label: isEn ? 'Shipping Tickets & Chat' : 'تذاكر ودعم الشحن (Turbo)', requiredPermissions: ['orders.turbo.view', 'orders.shipping.view'] },
                        { to: '/shipping/carrier-inbox', label: isEn ? 'Carrier Messages' : 'محادثات شركات الشحن', requiredPermissions: ['orders.turbo.view', 'orders.shipping.view'] },
                        { to: '/shipping-companies', label: t('sidebar.shippingCompanies'), requiredPermissions: ['orders.shipping.view'] },
                        { to: '/shipping-companies/performance', label: isEn ? 'Carrier Performance' : 'مقارنة أداء شركات الشحن', requiredPermissions: ['orders.shipping.view'] },
                        { to: '/settings/shipping-status-mapping', label: isEn ? 'Shipping Status Mapping' : 'ربط حالات الشحن', requiredPermissions: ['orders.shipping.view', 'orders.turbo.view'] },
                        { to: '/shipping-settlement', label: t('sidebar.shippingSettlement'), requiredPermissions: ['orders.shipping.view'] },
                    ],
                },
                {
                    to: isAnyAppActive(['order-invoicing', 'store-pro']) ? '/orders/invoices' : isAnyAppActive(['returns-settings']) ? '/returns' : '/products/reviews',
                    icon: FileText,
                    label: isEn ? 'Invoices, Returns & Reviews' : 'الفواتير والمرتجعات والتقييمات',
                    requiredPermissions: ['orders.invoices.view', 'orders.returns.view', 'orders.return-settings.view', 'orders.product-reviews.view'],
                    hidden: !isAnyAppActive(['order-invoicing', 'returns-settings', 'ugc-reviews-pro', 'store-pro']),
                    children: [
                        { to: '/settings/order-invoice', label: t('sidebar.orderInvoiceSettings'), requiredPermissions: ['orders.invoices.view'], hidden: !isAnyAppActive(['order-invoicing', 'store-pro']) },
                        { to: '/returns', label: t('sidebar.returnReviews'), requiredPermissions: ['orders.returns.view'], hidden: !isAnyAppActive(['returns-settings', 'store-pro']) },
                        { to: '/returns/settings', label: t('sidebar.returnSettings'), requiredPermissions: ['orders.return-settings.view'], hidden: !isAppActive('returns-settings') },
                        { to: '/products/reviews', label: t('sidebar.productReviews'), requiredPermissions: ['orders.product-reviews.view'], hidden: !isAnyAppActive(['ugc-reviews-pro', 'store-pro']) },
                    ],
                },
                {
                    to: '/settings/orders',
                    icon: Cog,
                    label: t('sidebar.ordersSettings'),
                    requiredPermissions: ['orders.settings.view', 'orders.customer-blocks.view', 'orders.workflow.view', 'orders.whatsapp-notifications.view', 'orders.integrations.view'],
                    children: [
                        { to: '/settings/orders/status-alerts', label: isEn ? 'Order Alerts' : 'تنبيهات الطلبات', requiredPermissions: ['orders.settings.view'] },
                        { to: '/settings/customer-blocks', label: t('sidebar.customerBlockSettings'), requiredPermissions: ['orders.customer-blocks.view'], hidden: !isAppActive('customer-blocks') },
                        { to: '/settings/order-workflow', label: t('sidebar.orderWorkflow'), requiredPermissions: ['orders.workflow.view'], hidden: !isAppActive('order-workflow') },
                        { to: '/settings/cod-deposit', label: t('sidebar.codDeposit'), requiredPermissions: ['orders.settings.view'], hidden: !isAppActive('cod-deposit') },
                        { to: '/orders/status-templates', label: t('sidebar.orderStatusTemplates'), requiredPermissions: ['orders.whatsapp-notifications.view'], hidden: !isAppActive('whatsapp-business') },
                        { to: '/platform-integrations', label: t('sidebar.platformIntegrations'), requiredPermissions: ['orders.integrations.view'], hidden: !isAnyAppActive(['woocommerce-pro', 'webhooks-pro']) },
                    ],
                },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || isEducationOnlyCompany || (!isStoreActive() && !isAnyAppActive(['pos-pro', 'order-core', 'cafe-restaurant-pro']))
        },

        // 3️⃣.2 أسطول المناديب والتوصيل الداخلي (قسم مستقل شامل معزول تماماً)
        {
            id: 'internal-courier-fleet',
            title: isEn ? 'Internal Courier Fleet' : 'أسطول المناديب والتوصيل الداخلي',
            icon: Truck,
            items: [
                { to: '/shipping/couriers', icon: Truck, label: isEn ? 'Courier Fleet Management' : 'إدارة أسطول المناديب', requiredPermissions: ['orders.shipping.view', 'courier.view'] },
                { to: '/shipping/courier-payroll', icon: Banknote, label: isEn ? 'Courier Payroll & Bonus' : 'مسير الرواتب والمكافآت', requiredPermissions: ['orders.shipping.view', 'courier.view'] },
                { to: '/shipping/delivery-runs', icon: MapPin, label: isEn ? 'Delivery Runs & Manifests' : 'رحلات التوزيع والمانيفست', requiredPermissions: ['orders.shipping.view', 'courier.runs.view'] },
                { to: '/shipping/courier-settlements', icon: Banknote, label: isEn ? 'Courier Settlements & Remittance' : 'تسويات وتوريد المناديب', requiredPermissions: ['orders.shipping.view', 'courier.settlement.view'] },
                { to: '/shipping/fleet-settings', icon: Cog, label: isEn ? 'Fleet Settings' : 'إعدادات أسطول التوصيل', requiredPermissions: ['orders.shipping.view', 'courier.settings.view'] },
            ],
            // 🔒 إخفاء القسم بالكامل إذا كان التطبيق غير مفعل في الماركت بليس
            hidden: user?.role === 'AFFILIATE' || !isAppActive('internal-courier-fleet')
        },

        // 3️⃣.3 عمليات وتشغيل الشحن (SHIP-W1B)
        {
            id: 'shipping-ops',
            title: isEn ? 'Shipping' : 'الشحن',
            icon: Package,
            items: [
                { to: '/shipping-ops', icon: LayoutDashboard, label: isEn ? 'Shipping Dashboard' : 'لوحة تشغيل الشحن', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/clients', icon: Users, label: isEn ? 'Shipping Clients' : 'عملاء الشحن', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/parcels', icon: Package, label: isEn ? 'Parcels & Shipments' : 'الشحنات والطرود', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/parcels/new', icon: Plus, label: isEn ? 'New Standalone Parcel' : 'إنشاء طرد جديد', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/auto-assign', icon: Sparkles, label: isEn ? 'Auto Assign' : 'التوزيع التلقائي', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/route-plans', icon: MapPin, label: isEn ? 'Route Plans' : 'خطط السير المسبقة', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/pickups', icon: Truck, label: isEn ? 'Pickup Requests' : 'طلبات الاستلام (Pickup)', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/hub-receive', icon: ScanLine, label: isEn ? 'Hub Inward & Sorting' : 'استلام وفرز الهاَب', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/branches', icon: Building2, label: isEn ? 'Shipping Branches' : 'فروع ومراكز الشحن', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/rate-cards', icon: CreditCard, label: isEn ? 'Client Rate Cards' : 'بطاقات أسعار العملاء', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/wallet', icon: Wallet, label: isEn ? 'Wallet & Ledger' : 'المحفظة والمعاملات', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/settlements', icon: Receipt, label: isEn ? 'COD Settlements' : 'تسويات وكشوف COD', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/reports', icon: BarChart3, label: isEn ? 'Shipping Reports' : 'تقارير الشحن', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/services', icon: Layers, label: isEn ? 'Extra Services & Requests' : 'الخدمات الإضافية والطلبات', requiredPermissions: ['orders.shipping.view'] },
                { to: '/shipping-ops/settings', icon: Settings, label: isEn ? 'Shipping Settings' : 'إعدادات الشحن والسياسات', requiredPermissions: ['orders.shipping.view'] },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['internal-courier-fleet', 'order-shipping-turbo'])
        },

        // 3️⃣.4 تقارير الوكلاء (AR-1)
        {
            id: 'agent-reports',
            title: isEn ? 'Agent Reports' : 'تقارير الوكلاء',
            icon: FileText,
            items: [
                { to: '/agent-reports', icon: FileBarChart, label: isEn ? 'Agent Reports' : 'تقارير الوكلاء' },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAppActive('agent-reports')
        },

        // 3️⃣.5 إحصائيات الطلبات
        {
            id: 'orders-analytics',
            title: t('sidebar.orderAnalytics'),
            icon: BarChart3,
            items: [
                { to: '/analytics/orders', icon: BarChart3, label: t('dashboard.overview') },
                { to: '/analytics/aov-cockpit', icon: Sparkles, label: isEn ? 'AOV Growth Cockpit' : 'مركز نمو السلة (AOV)' },
                { to: '/analytics/store', icon: LineChart, label: isEn ? 'Store & Funnel Analytics' : 'تحليلات المتجر ومسار التحويل' },
                { to: '/analytics/orders/orders', icon: Archive, label: t('sidebar.orderAnalytics') },
                { to: '/analytics/orders/revenue', icon: Banknote, label: t('sidebar.revenueAnalytics'), hidden: financialsHidden },
                { to: '/analytics/orders/products', icon: ShoppingBag, label: t('sidebar.productAnalytics') },
                { to: '/analytics/orders/variations', icon: Tag, label: t('sidebar.variationAnalytics') },
                { to: '/analytics/orders/categories', icon: Tag, label: t('sidebar.categoryAnalytics') },
                { to: '/analytics/orders/coupons', icon: Ticket, label: t('sidebar.couponAnalytics'), hidden: financialsHidden },
                { to: '/analytics/orders/stock', icon: ClipboardList, label: t('sidebar.stockAnalytics') },
                { to: '/analytics/orders/customers', icon: Users, label: t('sidebar.customerAnalytics'), hidden: financialsHidden },
                { to: '/analytics/orders/payments', icon: CreditCard, label: t('sidebar.paymentMethods'), hidden: financialsHidden },
                { to: '/analytics/orders/campaign-attribution', icon: Megaphone, label: t('sidebar.campaignAttribution'), hidden: !isAppActive('campaign-attribution') },
                { to: '/analytics/orders/profit', icon: DollarSign, label: t('sidebar.profitAnalytics'), hidden: financialsHidden },
                { to: '/analytics/orders/cod-performance', icon: Truck, label: t('sidebar.codPerformance') },
                { to: '/analytics/orders/today-ops', icon: Sparkles, label: t('sidebar.todayOps') },
                { to: '/analytics/orders/fulfillment-velocity', icon: Zap, label: isEn ? 'Fulfillment Velocity & Vintage' : t('sidebar.fulfillmentVelocity', 'سرعة الإنجاز وتوزيع أعمار الطلبات') },
                { to: '/analytics/orders/cancellations', icon: XCircle, label: t('sidebar.cancellationAnalytics') },
                { to: '/analytics/orders/delivery-rate', icon: Truck, label: t('sidebar.deliveryRate') },
                { to: '/analytics/orders/fulfillment', icon: PackageCheck, label: t('sidebar.productFulfillment') },
                { to: '/analytics/orders/delivery-returns', icon: Undo2, label: t('sidebar.deliveryReturnsAnalytics') },
                { to: '/analytics/orders/product-delivery-returns', icon: Package, label: isEn ? 'Product Delivery & Collection' : t('sidebar.productDeliveryReturns', 'تسليم وتحصيل المنتجات (أسباب المرتجع)') },
                { to: '/analytics/orders/regions', icon: MapPin, label: t('sidebar.regionAnalytics') },
                { to: '/analytics/orders/returns', icon: Undo2, label: t('sidebar.returnAnalytics') },
                { to: '/analytics/orders/returns-reasons', icon: ListChecks, label: t('sidebar.returnReasonsAnalytics') },
                { to: '/analytics/store', icon: Filter, label: t('sidebar.conversionFunnel'), hidden: true },
                { to: '/analytics/store', icon: BarChart3, label: t('sidebar.conversionRate'), hidden: true },
                { to: '/analytics/orders/team-performance', icon: Users, label: t('sidebar.teamPerformance') },
                { to: '/analytics/orders/abandoned-cart', icon: ShoppingCart, label: t('sidebar.abandonedCart') },
                { to: '/analytics/orders/advanced-plan', icon: ClipboardCheck, label: t('sidebar.developmentPlan') },
                { to: '/reports/profit-loss', icon: DollarSign, label: t('sidebar.profitLoss'), hidden: financialsHidden },
                { to: '/analytics/orders/plans', icon: Target, label: isEn ? 'Plans & Targets' : 'خطط التسعير والأهداف' },
                { to: '/analytics/orders/status-analysis', icon: BarChart3, label: t('sidebar.statusAnalysis') },
                { to: '/analytics/orders/status-movement', icon: GitBranch, label: t('sidebar.orderMovement') },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || isEducationOnlyCompany || !isAnyAppActive(['analytics-advanced', 'analytics-basic', 'orders-analytics'])
        },

        // 4️⃣ المنتجات
        {
            id: 'products',
            title: t('sidebar.productsSection'),
            icon: ShoppingBag,
            items: [
                { to: '/products', icon: ShoppingBag, label: t('sidebar.products') },
                { to: '/products/products-availability', icon: Table2, label: t('sidebar.productsAvailability'), requiredPermissions: ['products.view'] },
                { to: '/categories', icon: Tag, label: t('sidebar.categories') },
            ],
            hidden: user?.role === 'AFFILIATE' || isEducationOnlyCompany || (!isStoreActive() && !isAnyAppActive(['pos-pro', 'inventory-pro', 'cafe-restaurant-pro']))
        },

        // 4️⃣.7 المخزون
        {
            id: 'inventory',
            title: t('sidebar.inventorySection'),
            icon: ClipboardList,
            items: [
                { to: '/inventory', icon: Archive, label: t('sidebar.inventory') },
                { to: '/inventory/movements', icon: ArrowLeftRight, label: t('sidebar.stockMovements') },
                { to: '/inventory/warehouses', icon: Building, label: t('sidebar.warehouses'), hidden: !isAnyAppActive(['inventory-pro', 'multi-warehouse-pro', 'store-pro']) },
                { to: '/inventory/audits', icon: ClipboardList, label: t('sidebar.inventoryAudits') },
                { to: '/inventory/reorder-points', icon: AlertTriangle, label: t('sidebar.reorderPoints') },
                { to: '/inventory/analytics', icon: BarChart3, label: t('sidebar.orderAnalytics') },
                { to: '/inventory/reports', icon: BarChart3, label: t('sidebar.inventoryReports') },
                {
                    to: '/inventory/studio',
                    icon: Sparkles,
                    label: isEn ? 'AI Inventory & Pricing Studio' : 'مركز المخزون والتسعير الذكي (AI Studio)',
                },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['inventory-pro', 'multi-warehouse-pro', ...STORE_APP_SLUGS])
        },

        // 4️⃣.0 المدونة والـ SEO (Blog & Affiliate) — mens-grooming-pro compatible
        {
            id: 'blog',
            title: t('sidebar.blogSection'),
            icon: FileText,
            items: [
                { to: '/articles', icon: FileText, label: t('sidebar.articles') },
                { to: '/articles/new', icon: SquarePen, label: t('sidebar.newArticle') },
                { to: '/shop', icon: Store, label: t('sidebar.visitStore'), external: true },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAppActive('blog-pro')
        },

        // 4️⃣.1 تصميم وتنسيق المتجر (Storefront Design)
        {
            id: 'storefront-design',
            title: t('sidebar.storefrontSection'),
            icon: Palette,
            items: [
                {
                    to: '/shop',
                    icon: Store,
                    label: t('sidebar.visitStore'),
                    external: true
                },
                { to: '/settings/store', icon: Store, label: t('sidebar.storeSettings') },
                {
                    to: '/settings/storefront/editor',
                    icon: Palette,
                    label: t('sidebar.storefrontDesign')
                },
                { to: '/settings/custom-domain', icon: Link, label: t('sidebar.customDomain') },
                { to: '/settings/store/tools', icon: Sparkles, label: t('sidebar.conversionTools') },
                { to: '/settings/upsell', icon: TrendingUp, label: t('sidebar.upsellManagement') },
                { to: '/settings/post-purchase-offer', icon: Zap, label: isEn ? 'Post-Purchase Offer' : 'العرض بعد الطلب (Upsell)' },
                { to: '/admin/faqs', icon: HelpCircle, label: t('sidebar.faqs') },
                { to: '/admin/policies', icon: ClipboardCheck, label: t('sidebar.policies') },
                { to: '/settings/clarity', icon: BarChart3, label: t('sidebar.microsoftClarity') },
                { to: '/offers-review', icon: ClipboardList, label: t('sidebar.offersReview') },
                { to: '/coupons', icon: Ticket, label: t('sidebar.coupons'), hidden: !isAnyAppActive(['coupons-pro', 'store-pro']) },
                { to: '/settings/store-pages', icon: FileText, label: t('sidebar.storePages') },
                { to: '/settings/store-payment-offers', icon: BadgePercent, label: t('sidebar.paymentOffers') },
            ],
            // 🔒 متاح للمالك والأدمن فقط لتغيير تصميم المتجر
            hidden: user?.role === 'AFFILIATE' || isEducationOnlyCompany || (!isStoreActive() && !isAppActive('conversion-suite'))
        },

        // 4️⃣.9️⃣ إدارة الوكالة (Agency OS)
        {
            id: 'marketing-agency',
            title: isEn ? 'Marketing Agency (Agency OS)' : t('sidebar.marketingAgencySection', { defaultValue: 'إدارة الوكالة' }),
            icon: Briefcase,
            items: [
                { to: '/agency', icon: BarChart3, label: isEn ? 'Agency Dashboard' : t('sidebar.agencyOverview', { defaultValue: 'لوحة التحكم' }) },
                { to: '/agency?tab=proposals', icon: FileText, label: isEn ? 'Growth Proposals' : t('sidebar.agencyProposals', { defaultValue: 'عروض وخطط النمو' }) },
                { to: '/agency?tab=clients', icon: Users, label: isEn ? 'Clients & Pricing' : t('sidebar.agencyClients', { defaultValue: 'العملاء والأسعار' }) },
                { to: '/agency?tab=invoices', icon: Receipt, label: isEn ? 'Invoices & Profit' : t('sidebar.agencyInvoices', { defaultValue: 'الفواتير والأرباح' }) },
                { to: '/agency?tab=approvals', icon: ClipboardCheck, label: isEn ? 'Content Approvals' : t('sidebar.agencyApprovals', { defaultValue: 'موافقات المحتوى' }) },
                { to: '/agency?tab=activity', icon: History, label: isEn ? 'Activity Log' : t('sidebar.agencyActivity', { defaultValue: 'سجل النشاط' }) },
                { to: '/agency?tab=archive', icon: Archive, label: isEn ? 'Archive' : t('sidebar.agencyArchive', { defaultValue: 'الأرشيف' }) },
                { to: '/agency?tab=suite', icon: Briefcase, label: isEn ? 'Integrated Suite' : t('sidebar.agencySuite', { defaultValue: 'الأدوات المتكاملة' }) },
                { to: '/agency?tab=visual-identity', icon: Palette, label: isEn ? 'Visual Identity' : t('sidebar.agencyVisualIdentity', { defaultValue: 'الهوية البصرية' }) },
                { to: '/agency?tab=settings', icon: Settings2, label: isEn ? 'Agency Settings' : 'إعدادات الوكالة' },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAppActive('marketing-agency-pro'),
        },

        // 5️⃣ التسويق والإعلانات
        {
            id: 'marketing',
            title: isEn ? 'Marketing & Advertising' : t('sidebar.marketingSection'),
            icon: Megaphone,
            items: [
                // 1. استوديو الفيديو (AI Video Studio)
                {
                    to: '/advertising/video-studio',
                    icon: Clapperboard,
                    label: isEn ? 'AI Video Studio' : 'استوديو الفيديو AI',
                    hidden: !isAppActive('ai-video-studio'),
                },
                // 2. إعلانات Meta (فيسبوك) والحملات
                { to: '/advertising/all-companies', icon: Building2, label: isEn ? 'Ads of All Companies' : 'إعلانات كل الشركات', hidden: !hasMultipleCompanies },
                {
                    to: '/advertising/facebook-ads',
                    icon: Megaphone,
                    label: isEn ? 'Facebook Ads (Meta Ads)' : (t('sidebar.facebookAds') || 'إعلانات فيسبوك (Meta Ads)'),
                    children: [
                        { to: '/advertising/facebook-ads/create-ad', label: isEn ? 'Create Ad (Wizard)' : 'إنشاء إعلان جديد' },
                        { to: '/advertising/facebook-ads/campaigns', label: isEn ? 'Campaigns List' : 'قائمة الحملات الإعلانية' },
                        { to: '/advertising/facebook-ads/connection', label: isEn ? 'Meta Ads Connection' : (t('sidebar.metaAdsConnection') || 'ربط إعلانات Meta') },
                        { to: '/advertising/facebook-ads/automation-rules', label: isEn ? 'Automation Rules' : 'قواعد الأتمتة الإعلانية' },
                        { to: '/advertising/facebook-ads/budget-alerts', label: isEn ? 'WhatsApp Budget Alerts' : 'تنبيهات الرصيد WhatsApp' },
                        { to: '/advertising/facebook-ads/decision-reports', label: isEn ? 'Decision Reports & Profit' : t('sidebar.facebookAdsReports', 'تقارير الأرباح والقرارات') },
                        { to: '/advertising/facebook-ads/advantage-plus', label: isEn ? 'Advantage+ Shopping' : 'إعلانات Advantage+ والتسوق' },
                        { to: '/advertising/facebook-ads/dco', label: isEn ? 'Dynamic Creative (DCO)' : 'التوليف الإبداعي الديناميكي (DCO)' },
                        { to: '/advertising/facebook-ads/lead-forms', label: isEn ? 'Instant Lead Forms' : 'نماذج العملاء الفورية (Lead Forms)' },
                    ],
                },
                // 2.b إعلانات TikTok (TikTok for Business MCP)
                {
                    to: '/advertising/tiktok-ads',
                    icon: Megaphone,
                    label: isEn ? 'TikTok Ads Manager' : 'إدارة إعلانات TikTok',
                },
                // 3. الجماهير والكتالوج والاختبارات
                {
                    to: '/advertising/facebook-ads/audiences',
                    icon: Users,
                    label: isEn ? 'Audiences & Ad Testing' : 'الجماهير والاختبارات',
                    children: [
                        { to: '/advertising/facebook-ads/saved-audiences', label: isEn ? 'Saved Audiences' : 'الجماهير المحفوظة (Saved Audiences)' },
                        { to: '/advertising/facebook-ads/catalogs', label: isEn ? 'Product Catalogs' : 'كتالوجات المنتجات (Catalog)' },
                        { to: '/advertising/facebook-ads/ad-preview', label: isEn ? 'Ad Preview & QA' : 'معاينة الإعلانات (Ad Preview)' },
                        { to: '/advertising/facebook-ads/ad-library', label: isEn ? 'Ad Library & Research' : 'مكتبة الكرياتيف والبحث' },
                        { to: '/advertising/facebook-ads/tests', label: isEn ? 'A/B Tests' : 'اختبارات A/B Tests' },
                        { to: '/advertising/facebook-ads/geo', label: isEn ? 'Geographic Performance' : 'الأداء الجغرافي والمحافظات' },
                        { to: '/advertising/facebook-ads/attribution', label: isEn ? 'Attribution Settings' : 'إعدادات الإسناد ونوافذ التحويل' },
                    ],
                },
                // 4. التتبع وصفحات الهبوط
                {
                    to: trackingHidden ? '/advertising/product-landing-pages' : '/advertising/facebook-pixel',
                    icon: Target,
                    label: isEn ? 'Tracking & Landing Pages' : 'التتبع وصفحات الهبوط',
                    children: [
                        { to: '/advertising/snapchat-pixel', label: isEn ? 'Snapchat Pixel' : 'بيكسل سناب شات', hidden: trackingHidden },
                        { to: '/advertising/google-tag-manager', label: isEn ? 'Google Tag Manager' : t('sidebar.googleTagManager'), hidden: trackingHidden },
                        { to: '/advertising/google-analytics', label: isEn ? 'Google Analytics & Ads' : t('sidebar.googleAnalytics'), hidden: trackingHidden },
                        { to: '/advertising/product-landing-pages', label: isEn ? 'Product Landing Pages' : (t('sidebar.productLandingPages') || 'صفحات هبوط المنتجات') },
                        { to: '/advertising/funnel-wizard', label: isEn ? 'Quick Funnel' : (t('sidebar.quickFunnel') || 'مسار تحويل سريع') },
                    ],
                },
                // 5. تيك توك (متقدم)
                { to: '/tiktok/shop', icon: ShoppingBag, label: isEn ? 'TikTok Shop' : t('sidebar.tiktokShop'), hidden: !isAppActive('tiktok-integrations') },
                { to: '/tiktok-inbox', icon: MessageSquare, label: isEn ? 'TikTok Inbox' : t('sidebar.tiktokInbox'), hidden: !isAppActive('tiktok-integrations') },
                { to: '/advertising/tiktok-pixel', icon: Target, label: isEn ? 'TikTok Pixel' : 'بيكسل تيك توك', hidden: trackingHidden || !isAppActive('tiktok-integrations') },
                { to: '/tiktok/settings', icon: Cog, label: isEn ? 'TikTok Settings' : t('sidebar.tiktokSettings'), hidden: !isAppActive('tiktok-integrations') },
                // 6. حاسبات الربحية والتسعير
                {
                    to: '/tools/profitability-engine',
                    icon: Calculator,
                    label: isEn ? 'Profitability & Pricing Tools' : 'حاسبات الربحية والتسعير',
                    children: [
                        { to: '/tools/break-even', label: isEn ? 'Project Break-Even' : t('sidebar.projectBreakEven') },
                        { to: '/tools/product-break-even', label: isEn ? 'Product Break-Even' : t('sidebar.productBreakEven') },
                        { to: '/tools/pricing-strategy', label: isEn ? 'Pricing Strategy' : t('sidebar.pricingStrategy') },
                        { to: '/campaign-calculator', label: isEn ? 'Campaign Calculator' : t('sidebar.campaignCalculator') },
                        { to: '/tools/ad-budget-planner', label: isEn ? 'Ad Budget Planner' : t('sidebar.adBudgetPlanner') },
                        { to: '/tools/discount-impact', label: isEn ? 'Discount Impact' : t('sidebar.discountImpact') },
                        { to: '/tools/shipping-optimizer', label: isEn ? 'Shipping Optimizer' : t('sidebar.shippingOptimizer') },
                        { to: '/tools/monthly-pnl', label: isEn ? 'Monthly P&L' : t('sidebar.monthlyPnL') },
                        { to: '/tools/clv-calculator', label: isEn ? 'CLV Calculator' : t('sidebar.clvCalculator') },
                        { to: '/tools/upsell-planner', label: isEn ? 'Upsell Planner' : t('sidebar.upsellPlanner') },
                        { to: '/tools/refund-rate', label: isEn ? 'Refund Rate Calculator' : t('sidebar.refundRateCalculator') },
                    ],
                },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive([
                'facebook-ads-pro',
                'crm-basic',
                'tiktok-integrations',
                'ai-video-studio',
                'marketing-agency-pro',
                'ad-budget-planner',
                'product-break-even',
                'campaign-calculator',
                'monthly-pnl',
                'upsell-planner',
                'break-even',
                'pricing-strategy',
                'profitability-engine',
                'discount-impact',
                'shipping-optimizer',
                'clv-calculator',
                'refund-rate',
            ])
        },

        // 5️⃣.5 تحليل المنافسين
        {
            id: 'competitors',
            title: t('sidebar.competitors'),
            icon: TrendingUp,
            items: [
                { to: '/competitors', icon: TrendingUp, label: t('sidebar.competitors') },
                { to: '/competitors/gap-analysis', icon: LineChart, label: t('sidebar.gapAnalysis') },
                { to: '/competitors/reports', icon: ClipboardList, label: t('sidebar.competitorReports') },
                { to: '/competitors/settings', icon: Settings, label: t('sidebar.competitorSettings') },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAppActive('competitor-analysis')
        },

        // 4️⃣.2 العملاء
        {
            id: 'customers',
            title: t('sidebar.customers'),
            icon: Users,
            items: [
                { to: '/customers', icon: Users, label: t('sidebar.customers') },
                { to: '/leads/follow-ups', icon: ListChecks, label: 'متابعات الليدز' },
                { to: '/leads/pipeline', icon: Columns3, label: 'كانبان الليدز' },
                { to: '/customers/segments', icon: Filter, label: isEn ? 'Customer Segments' : (t('sidebar.customerSegments') || 'شرائح وتصنيف العملاء') },
                { to: '/customers/lists', icon: ListChecks, label: t('sidebar.customerLists') },
                { to: '/customers/points-center', icon: Trophy, label: isEn ? 'Loyalty Members & Points' : (t('sidebar.customerPointsCenter') || 'أعضاء ونقاط الولاء') },
                { to: '/customers/customer-notifications', icon: Bell, label: isEn ? 'Customer Notifications & Campaigns' : (t('sidebar.customerNotifications') || 'إشعارات وحملات العملاء') },
                { to: '/customers/settings', icon: Settings2, label: isEn ? 'Loyalty & Discount Settings' : (t('sidebar.customerLoyaltySettings') || 'إعدادات الولاء والخصم') },
                ...(user?.role === 'CUSTOMER' ? [{ to: '/wallet', icon: Wallet, label: t('sidebar.wallet') }] : []),
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان CRM غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['crm-basic', 'crm-lite'])
        },

        // 4️⃣.3 المشتريات
        {
            id: 'procurement',
            title: t('sidebar.procurement'),
            icon: ClipboardList,
            items: [
                { to: '/procurement/dashboard', icon: BarChart3, label: t('dashboard.title') },
                { to: '/procurement/suppliers', icon: Users, label: t('sidebar.suppliers') },
                { to: '/procurement/purchase-orders', icon: FileText, label: t('sidebar.purchaseOrders') },
                { to: '/procurement/purchase-invoices', icon: ClipboardCheck, label: t('sidebar.purchaseInvoices') },
                { to: '/procurement/supplier-payments', icon: Banknote, label: t('sidebar.supplierPayments') },
                { to: '/procurement/reports', icon: FileBarChart, label: isEn ? 'Procurement Reports' : 'تقارير المشتريات' },
                { to: '/procurement/settings', icon: Printer, label: isEn ? 'Invoice & Order Templates' : 'قوالب الفواتير والطباعة' },
            ],
            // 🔒 إخفاء القسم للمسوقين أو إذا كان غير مفعل
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['procurement-pro', 'store-pro'])
        },

        // 4️⃣.34 الكافيه والمطعم
        {
            id: 'cafe',
            title: isEn ? 'Cafe & Restaurant' : 'الكافيه والمطعم',
            icon: Coffee,
            items: [
                { to: '/cafe/recipes', icon: FlaskConical, label: isEn ? 'Recipes (BOM)' : 'معايير الرسيبي' },
                { to: '/cafe/audits', icon: ClipboardCheck, label: isEn ? 'Stock Audits' : 'جلسات الجرد' },
                { to: '/cafe/modifiers', icon: Sliders, label: isEn ? 'Drink Modifiers' : 'خيارات المشروبات' },
                { to: '/cafe/waste', icon: Trash2, label: isEn ? 'Operational Waste' : 'هدر وتالف البار' },
                { to: '/pos', icon: CreditCard, label: isEn ? 'Cloud POS' : 'نقطة البيع POS' },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['cafe-restaurant-pro'])
        },

        // 4️⃣.35 الخزينة والنفقات ورأس المال
        {
            id: 'treasury-expenses',
            title: isEn ? 'Treasury & Expenses' : 'الخزينة والنفقات ورأس المال',
            icon: Landmark,
            items: [
                { to: '/treasury-expenses?tab=expenses', icon: Receipt, label: isEn ? 'Expenses & Outflows' : 'النفقات والمصروفات' },
                { to: '/treasury-expenses?tab=treasury', icon: Landmark, label: isEn ? 'Treasury & Capital' : 'الخزنة ورأس المال' },
            ],
            hidden: user?.role === 'AFFILIATE'
        },

        // 4️⃣.4 البيع بالجملة
        {
            id: 'wholesale',
            title: t('sidebar.wholesale'),
            icon: Tag,
            items: [
                { to: '/wholesale/dashboard', icon: BarChart3, label: t('dashboard.title') },
                { to: '/wholesale/price-lists', icon: FileText, label: t('sidebar.priceLists') },
                { to: '/wholesale/customers', icon: Users, label: t('sidebar.wholesaleCustomers') },
                { to: '/wholesale/statements', icon: ClipboardCheck, label: t('sidebar.customerStatements') },
                { to: '/wholesale/debts', icon: AlertTriangle, label: t('sidebar.debtTracking') },
            ],
            hidden: user?.role === 'AFFILIATE' || !isAnyAppActive(['wholesale-pro'])
        },

        // 4️⃣.5 الافليت والدروب شيبنج
        {
            id: 'affiliate',
            title: t('sidebar.affiliateSection'),
            icon: DollarSign,
            hidden: !isAnyAppActive(['affiliate-pro', 'affiliate-program']),
            items: [
                ...(user?.role === 'OWNER' || user?.role === 'COMPANY_ADMIN' || user?.role === 'SUPER_ADMIN' ? [
                    { to: '/affiliates/management', icon: Users, label: t('sidebar.affiliateManagement') },
                    { to: '/affiliates/quick-actions', icon: Zap, label: t('sidebar.quickActions') },
                    { to: '/merchants', icon: Store, label: t('sidebar.merchants') },
                    { to: '/platform/commissions', icon: DollarSign, label: t('sidebar.commissions') },
                    { to: '/affiliates/settings', icon: Cog, label: t('sidebar.affiliateSettings') },
                    { to: '/affiliates/products/visibility', icon: Globe, label: t('sidebar.affiliateProductVisibility') },
                    { to: '/company-affiliates', icon: Store, label: t('sidebar.relatedCompanies') },
                ] : []),
                ...(user?.role === 'AFFILIATE' ? [
                    { to: '/affiliates/dashboard', icon: BarChart3, label: t('dashboard.title') },
                    { to: '/affiliates/orders', icon: Archive, label: t('sidebar.myOrders') },
                    { to: '/affiliates/orders/create', icon: SquarePen, label: t('sidebar.affiliateCreateOrder') },
                    { to: '/affiliates/commission', icon: Banknote, label: t('sidebar.commissions') },
                ] : [])
            ]
        },

        // 4️⃣.6 أمازون أفليت (Amazon Associates)
        {
            id: 'amazon-affiliate',
            title: t('sidebar.amazonAffiliateSection'),
            icon: Globe,
            hidden: !isAppActive('amazon-affiliate-pro'),
            items: [
                { to: '/amazon-affiliate/settings', icon: Cog, label: t('sidebar.amazonAffiliateSettings') },
                { to: '/amazon-affiliate/import', icon: Download, label: t('sidebar.amazonAffiliateImport') },
                { to: '/amazon-affiliate/products', icon: Package, label: t('sidebar.amazonAffiliateProducts') },
            ]
        },

        // 4️⃣.6.5 أفق التجارة | OmniSeller
        {
            id: 'marketplace-hub',
            title: t('sidebar.marketplaceHubSection', 'OmniSeller · أفق التجارة'),
            icon: Store,
            hidden: !isAppActive('marketplace-hub'),
            items: [
                { to: '/marketplace-hub', icon: LayoutDashboard, label: t('sidebar.marketplaceHubHome', 'نظرة عامة') },
                { to: '/marketplace-hub/dashboard', icon: BarChart3, label: t('sidebar.marketplaceHubDashboard', 'تحليلات القنوات') },
                { to: '/marketplace-hub/calculator', icon: Calculator, label: t('sidebar.marketplaceHubCalculator', 'حاسبة أرباح المنصات') },
                { to: '/marketplace-hub/studio', icon: Sparkles, label: t('sidebar.marketplaceHubStudio', 'استوديو الصور والمحتوى AI') },
                { to: '/marketplace-hub/qr-barcode', icon: ScanLine, label: t('sidebar.marketplaceHubQrBarcode', 'مولد QR والباركود') },
                { to: '/marketplace-hub/opportunities', icon: TrendingUp, label: t('sidebar.marketplaceHubOpportunities', 'دليل فرص البيع') },
                { to: '/marketplace-hub/market-ops', icon: Building2, label: t('sidebar.marketplaceHubMarketOps', 'الاستيراد والموردين') },
                { to: '/marketplace-hub/channels', icon: PlugZap, label: t('sidebar.marketplaceHubChannels', 'ربط المنصات والكريدت') },
            ]
        },

        // 4️⃣.7 برنامج شركاء المنصة (Platform Partner Program)
        {
            id: 'platform-partner',
            title: t('sidebar.partnerProgram'),
            icon: UserPlus,
            items: [
                { to: '/partner-dashboard', icon: Users, label: t('sidebar.partnerDashboard') },
            ],
            hidden: !isAppActive('partner-program'),
        },

        // 6️⃣ حسابي (للموظف)
        {
            id: 'my-account',
            title: t('sidebar.myAccountSection'),
            icon: CircleUser,
            hidden: !isAnyAppActive(['hr-basic', 'hr-core', 'hr-attendance-pro', 'hr-payroll', 'hr-assets', 'hr-recruitment']),
            items: [
                { to: '/my-dashboard', icon: BarChart3, label: t('sidebar.myDashboard'), hidden: !isAnyAppActive(['hr-basic', 'hr-core', 'hr-attendance-pro']) },
                { to: '/my-attendance', icon: Clock, label: t('sidebar.attendance'), hidden: !isAnyAppActive(['hr-attendance-pro', 'hr-basic', 'hr-core']) },
                { to: '/my-leaves', icon: Calendar, label: t('sidebar.myLeaves'), hidden: !isAnyAppActive(['hr-attendance-pro', 'hr-basic', 'hr-core']) },
                { to: '/my-permissions', icon: Clock, label: t('sidebar.myPermissions'), hidden: !isAnyAppActive(['hr-attendance-pro', 'hr-basic', 'hr-core']) },
                { to: '/my-payroll', icon: Banknote, label: t('sidebar.myPayroll'), hidden: !isAnyAppActive(['hr-payroll', 'hr-basic', 'hr-core']) },
                { to: '/my-deductions', icon: Banknote, label: t('sidebar.myDeductions'), hidden: !isAnyAppActive(['hr-payroll', 'hr-basic', 'hr-core']) },
                { to: '/my-performance', icon: Award, label: 'تقييم أدائي 360°', hidden: !isAnyAppActive(['hr-basic', 'hr-core', 'hr-payroll', 'hr-assets', 'hr-attendance-pro']) },
                { to: '/my-warnings', icon: AlertTriangle, label: t('sidebar.warnings'), hidden: !isAnyAppActive(['hr-basic', 'hr-core']) },
                { to: '/my-promotions', icon: TrendingUp, label: t('sidebar.myPromotions'), hidden: !isAnyAppActive(['hr-basic', 'hr-core']) },
                { to: '/my-rewards', icon: Trophy, label: t('sidebar.myRewards'), hidden: !isAnyAppActive(['hr-assets', 'hr-basic', 'hr-core']) },
                { to: '/my-training', icon: GraduationCap, label: t('sidebar.myTraining'), hidden: !isAnyAppActive(['hr-assets', 'hr-basic', 'hr-core']) },
                { to: '/my-custody', icon: Monitor, label: t('sidebar.myCustody'), hidden: !isAnyAppActive(['hr-assets', 'hr-basic', 'hr-core']) },
                { to: '/my-feedback', icon: FileText, label: t('sidebar.mySuggestions'), hidden: !isAnyAppActive(['hr-basic', 'hr-core']) },
                { to: '/my-resignation', icon: FileText, label: t('sidebar.myResignation'), hidden: !isAnyAppActive(['hr-basic', 'hr-core']) },
                { to: '/my-advances', icon: Banknote, label: t('sidebar.myAdvances'), hidden: !isAnyAppActive(['hr-payroll', 'hr-basic', 'hr-core']) },
                { to: '/profile', icon: CircleUser, label: t('sidebar.myProfile') },
                { to: '/my-activity', icon: ClipboardList, label: t('sidebar.myActivity') },
            ]
        },

        // 6️⃣.5 الشركة (مدمج: شركاتي + إدارة الشركة + القانونية)
        ...(['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'].includes(user?.role || '') ? [{
            id: 'company',
            title: t('sidebar.companyManagementSection'),
            icon: Building,
            items: [
                { to: '/my-companies/hr', icon: BarChart3, label: t('sidebar.companiesDashboard'), hidden: !hasMultipleCompanies },
                { to: '/my-companies/reports', icon: LineChart, label: t('sidebar.unifiedReports'), hidden: !hasMultipleCompanies || !isAnyAppActive(['pos', ...STORE_APP_SLUGS]) },
                { to: '/my-companies/attendance', icon: CheckCircle2, label: t('sidebar.attendanceReport'), hidden: !hasMultipleCompanies || !isAnyAppActive(['hr-basic', 'hr-core', 'hr-attendance-pro', 'hr-payroll', 'hr-assets', 'hr-recruitment']) },
                { to: '/my-companies/links', icon: Building, label: t('sidebar.companyLinks') },
                { to: '/users', icon: Users, label: t('sidebar.usersManagement') },
                { to: '/settings/company', icon: Settings, label: t('sidebar.companySettings') },
                { to: '/settings/agency-partnership', icon: ShieldCheck, label: isEn ? 'Agency Partnerships' : 'طلبات الشراكة والوكالات' },
                { to: '/settings/developer', icon: Terminal, label: isEn ? 'Developer Hub' : 'المطورون' },
                { to: '/company/activity', icon: BarChart3, label: t('sidebar.companyActivity') },
                { to: '/roles', icon: Key, label: t('sidebar.rolesManagement') },
            ]
        }] : []),

        // 7️⃣ الموارد البشرية (للإدارة)
        ...(['SUPER_ADMIN', 'COMPANY_ADMIN', 'OWNER', 'MANAGER'].includes(user?.role || '') ? [{
            id: 'hr',
            title: t('sidebar.hrSection'),
            icon: Users,
            items: [
                { to: '/hr', icon: BarChart3, label: t('sidebar.hrDashboard') },
                { to: '/hr/employees', icon: Users, label: t('sidebar.employees') },
                { to: '/hr/online', icon: Radio, label: t('sidebar.onlineTeam') },
                { to: '/hr/monitor', icon: Monitor, label: 'مراقبة نشاط الموظفين والأجهزة' },
                { to: '/hr/departments', icon: Building, label: t('sidebar.departments') },
                { to: '/hr/attendance', icon: CheckCircle2, label: t('sidebar.attendance') },
                { to: '/hr/leaves', icon: Calendar, label: t('sidebar.leaves') },
                { to: '/hr/permissions', icon: Clock, label: t('sidebar.permissions') },
                { to: '/hr/shifts', icon: Calendar, label: t('sidebar.shifts') },
                { to: '/hr/payroll', icon: Banknote, label: t('sidebar.payroll') },
                { to: '/hr/salary-updates', icon: Banknote, label: t('sidebar.salaryUpdates') },
                { to: '/hr/salary-history', icon: ClipboardList, label: t('sidebar.salaryHistory') },
                { to: '/hr/deductions', icon: Banknote, label: t('sidebar.deductions') },
                { to: '/hr/benefits', icon: Banknote, label: t('sidebar.benefits') },
                { to: '/hr/performance-reviews', icon: BarChart3, label: t('sidebar.performanceReviews') },
                { to: '/hr/performance-360', icon: Trophy, label: 'لوحة تقييم الفريق 360°' },
                { to: '/hr/training', icon: CheckCircle2, label: t('sidebar.training') },
                { to: '/hr/feedback', icon: FileText, label: t('sidebar.feedback') },
                { to: '/hr/warnings', icon: FileText, label: t('sidebar.warnings') },
                { to: '/hr/promotions', icon: TrendingUp, label: t('sidebar.promotions') },
                { to: '/hr/resignations', icon: FileText, label: t('sidebar.resignations') },
                { to: '/hr/advances', icon: Banknote, label: t('sidebar.advances') },
                { to: '/hr/audit-logs', icon: ClipboardList, label: t('sidebar.auditLogs') },
                { to: '/hr/company-policy', icon: FileText, label: t('sidebar.companyPolicy') },
                { to: '/hr/reports-hub', icon: FileText, label: t('sidebar.hrReports') },
                { to: '/hr/reporting/forms', icon: ClipboardList, label: t('sidebar.reportingForms') },
                { to: '/hr/assets', icon: Monitor, label: t('sidebar.assets') },
                { to: '/hr/recruitment', icon: Users, label: t('sidebar.recruitment') },
                { to: '/hr/settings', icon: Settings, label: t('sidebar.hrSettings') },
                { to: '/hr/integrations', icon: Key, label: 'الربط الخارجي والـ AI' },
                { to: '/whatsapp/templates?category=HR', icon: Bell, label: t('sidebar.whatsappNotifications') },
                { to: '/hr/rewards', icon: Star, label: t('sidebar.rewards.title') },
            ],
            // 🔒 إخفاء إذا كان غير مفعل
            hidden: !isAnyAppActive(['hr-basic', 'hr-core', 'hr-attendance-pro', 'hr-payroll', 'hr-assets', 'hr-recruitment'])
        }] : []),

        // 7️⃣.5 المواعيد
        {
            id: 'appointments',
            title: t('sidebar.appointments'),
            icon: Calendar,
            hidden: !isAppInstalled('booking-app'),
            items: [
                { to: '/appointments', icon: Calendar, label: t('sidebar.appointments') },
            ]
        },

        // 7️⃣.5️⃣ النظام الطبي
        {
            id: 'medical-center',
            title: t('sidebar.medicalCenter'),
            icon: Heart,
            hidden: !isAppInstalled('medical-system'),
            items: [
                { to: '/admin/booking/dashboard', icon: BarChart3, label: t('sidebar.bookingDashboard') },
                { to: '/admin/booking/appointments', icon: Calendar, label: t('sidebar.bookingAppointments') },
                { to: '/admin/booking/calendar', icon: CalendarDays, label: t('sidebar.bookingCalendar') },
                { to: '/admin/booking/branches', icon: Building2, label: t('sidebar.bookingBranches') },
                { to: '/admin/booking/doctors', icon: Users, label: t('sidebar.bookingDoctors') },
                { to: '/admin/booking/services', icon: Wrench, label: t('sidebar.bookingServices') },
                { to: '/admin/booking/patients', icon: Users, label: t('sidebar.bookingPatients') },
                { to: '/admin/booking/invoices', icon: BarChart3, label: t('sidebar.bookingInvoices') },
                { to: '/admin/booking/price-lists', icon: Tag, label: t('sidebar.bookingPriceLists') },
                { to: '/admin/booking/workflow', icon: ListChecks, label: t('sidebar.bookingWorkflow') },
                { to: '/admin/booking/reports', icon: BarChart3, label: t('sidebar.bookingReports') },
                { to: '/admin/booking/operations', icon: Printer, label: t('sidebar.bookingOperations') },
                { to: '/admin/booking/insurance-companies', icon: ShieldCheck, label: t('sidebar.bookingInsuranceCompanies') },
                { to: '/admin/booking/member-types', icon: Percent, label: t('sidebar.bookingMemberTypes') },
            ]
        },

        // 7️⃣.6️⃣ نظام المعمل
        {
            id: 'lab',
            title: t('sidebar.labModule'),
            icon: FlaskConical,
            hidden: !isAppInstalled('lab-app'),
            items: [
                { to: '/lab/dashboard', icon: BarChart3, label: t('sidebar.labDashboard') },
                { to: '/lab/reception', icon: Inbox, label: t('sidebar.labReception') },
                { to: '/lab/patients', icon: Users, label: t('sidebar.labPatients') },
                { to: '/lab/orders', icon: ListChecks, label: t('sidebar.labOrders') },
                { to: '/lab/reports-medical', icon: FileText, label: t('sidebar.labMedicalReports') },
                { to: '/lab/tests', icon: FlaskConical, label: t('sidebar.labTests') },
                { to: '/lab/cultures', icon: Dna, label: t('sidebar.labCultures') },
                { to: '/lab/price-lists', icon: Tag, label: t('sidebar.labPriceLists') },
                { to: '/lab/contracts', icon: FileText, label: t('sidebar.labContracts') },
                { to: '/lab/branches', icon: Building2, label: t('sidebar.labBranches') },
                { to: '/lab/invoices', icon: CreditCard, label: t('sidebar.labInvoices') },
                { to: '/lab/reports', icon: BarChart3, label: t('sidebar.labReports') },
                { to: '/lab/home-visits', icon: Home, label: t('sidebar.labHomeVisits') },
                { to: '/lab/settings', icon: Settings, label: t('sidebar.labSettings') },
            ]
        },

        // 7️⃣.6️⃣.6️⃣ نظام معمل الأسنان
        {
            id: 'dental-lab',
            title: t('sidebar.dentalLabModule'),
            icon: Stethoscope,
            hidden: !isAppInstalled('dental-lab-app'),
            items: [
                { to: '/dental-lab/dashboard', icon: BarChart3, label: t('sidebar.dentalLabDashboard') },
                { to: '/dental-lab/cases', icon: ListChecks, label: t('sidebar.dentalLabCases') },
                { to: '/dental-lab/doctors', icon: Users, label: t('sidebar.dentalLabDoctors') },
                { to: '/dental-lab/work-types', icon: Tag, label: t('sidebar.dentalLabWorkTypes') },
                { to: '/dental-lab/materials', icon: Package, label: t('sidebar.dentalLabMaterials', 'الخامات والمخزون') },
                { to: '/dental-lab/technicians', icon: Users, label: t('sidebar.dentalLabTechnicians') },
                { to: '/dental-lab/invoices', icon: CreditCard, label: t('sidebar.dentalLabInvoices') },
                { to: '/dental-lab/settings', icon: Settings, label: t('sidebar.dentalLabSettings') },
                { to: '/dental-lab/notifications', icon: BellRing, label: t('sidebar.dentalLabNotifications') },
                { to: '/dental-lab/reports', icon: BarChart3, label: t('sidebar.dentalLabReports') },
            ]
        },

        // 7️⃣.6️⃣.6️⃣.b نظام الحسابات المالية العامة
        {
            id: 'accounting',
            title: isEn ? 'General Accounting' : t('sidebar.accountingSection', 'الحسابات المالية العامة'),
            icon: Landmark,
            hidden: !isAppInstalled('accounting') && !isAppInstalled('accounting-app'),
            items: [
                { to: '/accounting', icon: BarChart3, label: isEn ? 'Overview' : t('sidebar.accountingOverview', 'نظرة عامة') },
                { to: '/accounting/coa', icon: Table2, label: isEn ? 'Chart of Accounts' : t('sidebar.accountingCoa', 'دليل الحسابات') },
                { to: '/accounting/entries', icon: FileText, label: isEn ? 'Journal Entries' : t('sidebar.accountingEntries', 'قيود اليومية') },
                { to: '/accounting/ledger', icon: BookOpen, label: isEn ? 'General Ledger' : t('sidebar.accountingLedger', 'الأستاذ العام') },
                { to: '/accounting/trial-balance', icon: Calculator, label: isEn ? 'Trial Balance' : t('sidebar.accountingTrialBalance', 'ميزان المراجعة') },
                { to: '/accounting/income-statement', icon: TrendingUp, label: isEn ? 'Income Statement' : t('sidebar.accountingIncomeStatement', 'قائمة الدخل') },
                { to: '/accounting/balance-sheet', icon: Landmark, label: isEn ? 'Balance Sheet' : t('sidebar.accountingBalanceSheet', 'الميزانية العمومية') },
                { to: '/accounting/periods', icon: Calendar, label: isEn ? 'Fiscal Periods' : t('sidebar.accountingPeriods', 'الفترات المالية') },
                { to: '/accounting/vat-report', icon: Receipt, label: isEn ? 'VAT Report' : t('sidebar.accountingVatReport', 'إقرار ض.ق.م') },
                { to: '/accounting/settings', icon: Settings, label: isEn ? 'Settings & Auto-Posting' : t('sidebar.accountingSettings', 'الإعدادات والترحيل') },
            ]
        },

        // 7️⃣.6️⃣.6️⃣.c نظام إدارة وتكاليف التصنيع والتشغيل MES
        {
            id: 'manufacturing',
            title: isEn ? 'Manufacturing (MES)' : t('sidebar.manufacturingSection', 'التصنيع والتشغيل'),
            icon: Factory,
            hidden: !isAppInstalled('manufacturing') && !isAppInstalled('manufacturing-app') && !isAppInstalled('cat-app-manufacturing'),
            items: [
                { to: '/manufacturing', icon: LayoutDashboard, label: isEn ? 'Overview' : t('sidebar.manufacturingOverview', 'نظرة عامة') },
                { to: '/manufacturing/orders', icon: ClipboardList, label: isEn ? 'Production Orders' : t('sidebar.manufacturingOrders', 'أوامر الإنتاج والتشغيل') },
                { to: '/manufacturing/customer-orders', icon: FileText, label: isEn ? 'Customer Orders (CMT)' : t('sidebar.manufacturingCustomerOrders', 'أوامر العملاء (التصنيع للغير)') },
                { to: '/manufacturing/samples', icon: FlaskConical, label: isEn ? 'Sample Orders' : t('sidebar.manufacturingSamples', 'أوامر العينات') },
                { to: '/manufacturing/partner-factories', icon: Building2, label: isEn ? 'Partner Factories' : t('sidebar.manufacturingPartnerFactories', 'المصانع الشركاء') },
                { to: '/manufacturing/reviews', icon: ShieldCheck, label: isEn ? 'Factory Updates Review' : t('sidebar.manufacturingReviews', 'مراجعة تحديثات المصانع') },
                { to: '/manufacturing/boms', icon: ListTree, label: isEn ? 'Bill of Materials (BOM)' : t('sidebar.manufacturingBoms', 'قوائم المكونات (BOM)') },
                { to: '/manufacturing/stage-templates', icon: ListOrdered, label: isEn ? 'Stage Templates Library' : t('sidebar.manufacturingStageTemplates', 'مكتبة مراحل الإنتاج') },
                { to: '/manufacturing/tech-packs', icon: BookOpen, label: isEn ? 'Technical Packs' : t('sidebar.manufacturingTechPacks', 'ملفات المنتجات الفنية') },
                { to: '/manufacturing/size-charts', icon: Ruler, label: isEn ? 'Size Charts' : t('sidebar.manufacturingSizeCharts', 'جداول المقاسات') },
                { to: '/manufacturing/fabric-calculator', icon: Calculator, label: isEn ? 'Fabric Calculator' : t('sidebar.manufacturingFabricCalculator', 'حاسبة القماش') },
                { to: '/manufacturing/reports', icon: LineChart, label: isEn ? 'Cost & Scrap Reports' : t('sidebar.manufacturingReports', 'تقارير الإنتاج والتكاليف') },
                { to: '/manufacturing/settings', icon: Settings, label: isEn ? 'Factory Settings' : t('sidebar.manufacturingSettings', 'إعدادات التصنيع') },
            ]
        },

        // 7️⃣.6️⃣.7️⃣ أكاديمية ماكس بي
        {
            id: 'academy',
            title: isEn ? 'MaxP Academy' : t('sidebar.academyModule', 'أكاديمية ماكس بي'),
            icon: GraduationCap,
            hidden: !isAppInstalled('academy-app') && !isAppInstalled('academy'),
            items: [
                { to: '/academy/dashboard', icon: BarChart3, label: isEn ? 'Academy Dashboard' : t('sidebar.academyDashboard', 'لوحة الأكاديمية') },
                { to: '/academy/courses', icon: BookOpen, label: isEn ? 'Courses Management' : t('sidebar.academyCourses', 'إدارة الكورسات') },
                { to: '/academy/catalog', icon: Store, label: isEn ? 'Student Portal & Catalog' : t('sidebar.academyCatalog', 'بوابة الطلاب والكتالوج') },
                { to: '/academy/students', icon: Users, label: isEn ? 'Students & Progress' : t('sidebar.academyStudents', 'الطلاب والتقدم') },
                { to: '/academy/sources', icon: Target, label: isEn ? 'Campaign Sources' : t('sidebar.academySources', 'مصادر التسجيل والحملات') },
            ]
        },

        // 7️⃣.6️⃣.5 نظام الأشعة
        {
            id: 'radiology',
            title: t('sidebar.radiologyModule'),
            icon: Radiation,
            hidden: !isAppInstalled('radiology-app'),
            items: [
                { to: '/radiology/dashboard', icon: BarChart3, label: t('sidebar.radiologyDashboard') },
                {
                    to: '/radiology/queue',
                    icon: ListChecks,
                    label: t('sidebar.radiologyGroupToday'),
                    children: [
                        { to: '/radiology/rooms', label: t('sidebar.radiologyRooms'), icon: DoorOpen },
                    ],
                },
                {
                    to: '/radiology/exam-types',
                    icon: ScanLine,
                    label: t('sidebar.radiologyGroupResources'),
                    hidden: !isRadiologyManager,
                    children: [
                        { to: '/radiology/exam-categories', label: t('sidebar.radiologyExamCategories') },
                        { to: '/radiology/price-lists', label: t('sidebar.radiologyPriceLists') },
                        { to: '/radiology/radiologists', label: t('sidebar.radiologyRadiologists') },
                        { to: '/radiology/referring-physicians', label: t('sidebar.radiologyReferringPhysicians') },
                        { to: '/radiology/referral-sources', label: t('sidebar.radiologyReferralSources') },
                        { to: '/radiology/marketing-reps', label: t('sidebar.radiologyMarketingReps') },
                        { to: '/radiology/external-partners', label: t('sidebar.radiologyExternalPartners') },
                    ],
                },
                {
                    to: '/radiology/invoices',
                    icon: CreditCard,
                    label: t('sidebar.radiologyGroupFinance'),
                    hidden: !isRadiologyManager,
                    children: [
                        { to: '/radiology/insurance-invoices', label: t('sidebar.radiologyInsuranceInvoices') },
                        { to: '/radiology/insurance-ledger', label: t('sidebar.radiologyInsuranceLedger') },
                        { to: '/radiology/insurance-companies', label: t('sidebar.radiologyInsuranceCompanies') },
                        { to: '/radiology/cashier-shifts', label: t('sidebar.radiologyCashierShifts') },
                    ],
                },
                {
                    to: '/radiology/statistics',
                    icon: BarChart3,
                    label: t('sidebar.radiologyGroupAnalytics'),
                    hidden: !isRadiologyManager,
                    children: [
                        { to: '/radiology/price-quote', label: t('sidebar.radiologyPriceQuote') },
                        { to: '/radiology/reports-overview', label: t('sidebar.radiologyReportsOverview') },
                    ],
                },
                {
                    to: '/radiology/contracts',
                    icon: FileText,
                    label: t('sidebar.radiologyGroupSettings'),
                    hidden: !isRadiologyManager,
                    children: [
                        { to: '/radiology/branches', label: t('sidebar.radiologyBranches') },
                        { to: '/radiology/settings', label: t('sidebar.radiologySettings') },
                    ],
                },
            ]
        },

        // 7️⃣.7️⃣ النظام التعليمي
        buildEducationSection(t, isEn, isAppInstalled, educationSettings, isEducationOnlyCompany),

        // 7️⃣.8️⃣ نظام الفنادق
        {
            id: 'hotel',
            title: t('sidebar.hotelModule'),
            icon: Building2,
            hidden: !isAppInstalled('hotel-app'),
            items: [
                { to: '/admin/hotel', icon: Building2, label: t('sidebar.hotelDashboard') },
            ]
        },

        // 8️⃣ نماذج التسجيل
        {
            id: 'forms',
            title: t('sidebar.formsBuilder'),
            icon: FileText,
            hidden: !isAppInstalled('forms-app'),
            items: [
                { to: '/admin/forms', icon: FileText, label: t('sidebar.forms') },
            ]
        },

        // 8️⃣.5️⃣ طلبات الخدمات
        {
            id: 'service-requests',
            title: t('sidebar.serviceRequests'),
            icon: ClipboardList,
            hidden: !isAppInstalled('service-request-app'),
            items: [
                { to: '/admin/services', icon: SquarePen, label: t('sidebar.serviceManagement') },
                { to: '/admin/service-orders', icon: ClipboardList, label: t('sidebar.serviceOrders') },
                { to: '/admin/services/settings', icon: Settings, label: isEn ? 'Services Settings' : 'إعدادات الخدمات' },
            ]
        },

        // 9️⃣ إدارة المهام والمشاريع
        {
            id: 'tasks',
            title: t('sidebar.tasksWorkspace'),
            icon: CheckCircle2,
            hidden: !(
                ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'].includes(user?.role || '') ||
                isAnyAppActive(['business-tools', 'tasks', 'tasks-management', 'projects'])
            ),
            items: [
                { to: '/tasks', icon: CheckCircle2, label: t('sidebar.tasks') || 'كل المهام' },
                { to: '/tasks/projects', icon: FolderOpen, label: t('sidebar.taskProjects') || 'المشاريع' },
                { to: '/tasks/categories', icon: Tag, label: t('sidebar.taskCategories') || 'أقسام المهام' },
                { to: '/tasks/compliance', icon: ShieldCheck, label: 'متابعة الإنجاز' },
                { to: '/tasks/backlog', icon: Sparkles, label: 'الأفكار وقائمة الانتظار' },
                { to: '/goals', icon: Target, label: t('sidebar.goals') || 'أهداف العمل' },
                { to: '/tasks/settings', icon: Settings, label: t('sidebar.taskSettings') || 'إعدادات المهام' },
                {
                    to: '/tasks/integrations',
                    icon: PlugZap,
                    label: t('sidebar.taskIntegrations') || 'تكاملات المهام',
                    hidden: !canManageTaskIntegrations,
                },
            ],
        },

        // 1️⃣1️⃣ التطبيقات والفواتير
        {
            id: 'marketplace',
            title: t('sidebar.marketplace'),
            icon: Box,
            items: [
                { to: '/marketplace', icon: Box, label: isEn ? 'App Marketplace' : 'متجر التطبيقات' },
                { to: '/my-apps', icon: Grid3x3, label: t('sidebar.myApps') },
                { to: '/marketplace/history', icon: History, label: isEn ? 'Apps Activity Log' : 'سجل التطبيقات' },
                { to: '/marketplace/downloads', icon: Monitor, label: isEn ? 'Device & Mobile Apps' : 'تطبيقات الأجهزة والموبايل' },
                { to: '/marketplace/agents', icon: Bot, label: isEn ? 'Agents Marketplace' : 'سوق الإيجنت (Workforce)' },
                { to: '/marketplace/themes', icon: Palette, label: t('sidebar.storeThemes') },
                { to: '/marketplace/bundles', icon: Gift, label: t('sidebar.browseBundles') },
                { to: '/payments', icon: Wallet, label: t('sidebar.myPayments') },
            ],
            // 🔒 إخفاء القسم للمسوقين
            hidden: user?.role === 'AFFILIATE'
        },

        // 1️⃣2️⃣ الإشعارات والأدوات
        {
            id: 'notifications',
            title: t('sidebar.notificationsSection'),
            icon: Bell,
            items: [
                { to: '/notifications', icon: Bell, label: t('sidebar.notifications') },
                { to: '/reminders', icon: BellPlus, label: t('sidebar.reminders') },
                { to: '/notification-settings', icon: Cog, label: t('sidebar.notificationSettings') },
            ],
            hidden: !isAnyAppActive(['notification-automation'])
        },

        // 1️⃣4️⃣ الإعدادات (قسم موحد)
        {
            id: 'settings',
            title: t('sidebar.settingsSection'),
            icon: Settings,
            items: [
                { to: '/settings', icon: Cog, label: t('sidebar.settings') },
                { to: '/settings/profile', icon: CircleUser, label: t('sidebar.profileSettings') },
                { to: '/settings/security', icon: ShieldCheck, label: t('sidebar.securitySettings') },
                { to: '/settings/appearance', icon: Paintbrush, label: t('sidebar.appearanceSettings'), hidden: !['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'].includes(user?.role || '') },
                { to: '/settings/sidebar', icon: ListOrdered, label: t('sidebar.sidebarSettings') },
                { to: '/settings/devices', icon: Monitor, label: isEn ? 'Authorized Devices' : 'الأجهزة المعتمدة', hidden: !['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(user?.role || '') },
            ]
        },

    ];

    // Apply dynamic sidebar management overrides (from DB settings + user settings)
    let result = applySidebarOverrides(sidebarConfig, sidebarManagementData, user?.role, userSidebarSettings, user, isEn, educationSettings);

    // Strict per-user app assignment: when assignedApps is configured (non-empty),
    // only the sections belonging to those apps remain.
    // For OWNER and SUPER_ADMIN roles, core administrative sections (company, settings,
    // marketplace, my-account) remain accessible so owners can always manage their company.
    if (assignedApps && assignedApps.length > 0) {
        const normalizedAssigned = assignedApps.map((a) => a.trim().toLowerCase()).filter(Boolean);
        const isAssigned = (section: SidebarSection): boolean => {
            if (['OWNER', 'SUPER_ADMIN'].includes(user?.role || '') && ['company', 'settings', 'my-account', 'marketplace', 'agent-reports'].includes(section.id)) {
                return true;
            }
            if (user?.role === 'SUPER_ADMIN' && section.id.startsWith('platform-') && section.requiredRoles?.includes('SUPER_ADMIN')) {
                return true;
            }
            const slugs = resolveSectionAppSlugs(section.id);
            if (slugs.length === 0) return false;
            return slugs.some((slug) => normalizedAssigned.includes(slug.toLowerCase()));
        };
        result = result.filter(isAssigned);
    }

    return result;
};

/**
 * Direct mapping for vertical & operational sections to their marketplace app slugs.
 * Ensures robust mapping even if APP_REGISTRY metadata is modified or queried by sectionId.
 */
const SECTION_APP_FALLBACKS: Record<string, string[]> = {
    'accounting': ['accounting', 'accounting-app'],
    'manufacturing': ['manufacturing', 'manufacturing-app', 'cat-app-manufacturing'],
    'dental-lab': ['dental-lab-app'],
    'lab': ['lab-app'],
    'radiology': ['radiology-app'],
    'medical-center': ['medical-system'],
    'education': ['education-app'],
    'hotel': ['hotel-app'],
    'forms': ['forms-app'],
    'tasks': ['business-tools'],
    'academy': ['academy-app'],
    'agent-reports': ['agent-reports', 'agent-reports-app', 'cat-app-agent-reports'],
};

/**
 * Resolve the marketplace app slugs that a sidebar section belongs to, based on
 * the app registry section mapping.
 */
const resolveSectionAppSlugs = (sectionId: string): string[] => {
    const rawId = sectionId.toLowerCase();
    const matching = APP_REGISTRY.filter(
        (app) => app.sectionIds.includes(sectionId) || app.id === sectionId,
    );
    const slugs = new Set<string>([
        rawId,
        rawId.endsWith('-app') ? rawId.replace(/-app$/, '') : `${rawId}-app`,
        rawId.endsWith('-section') ? rawId.replace(/-section$/, '') : `${rawId}-section`,
        rawId.endsWith('-module') ? rawId.replace(/-module$/, '') : `${rawId}-module`,
    ]);
    for (const app of matching) {
        slugs.add(app.id.toLowerCase());
        if (app.requiredApps && app.requiredApps.length > 0) {
            for (const req of app.requiredApps) {
                slugs.add(req.toLowerCase());
            }
        }
    }
    const fallbacks = SECTION_APP_FALLBACKS[sectionId];
    if (fallbacks) {
        for (const fb of fallbacks) {
            slugs.add(fb.toLowerCase());
        }
    }
    return Array.from(slugs);
};
