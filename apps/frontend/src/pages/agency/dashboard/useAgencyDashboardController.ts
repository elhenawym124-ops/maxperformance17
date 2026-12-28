import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { useOptionalAuth } from "../../../hooks/useAuthSimple";
import {
  calculateClientStatement,
  generateWhatsAppInvoiceMessage,
} from "./invoiceCalculations";
import {
  createInvoiceShareLink,
  downloadInvoiceFile,
  downloadInvoicesFile,
  type InvoiceExportFormat,
} from "./invoiceExport";
import {
  AgencyApproval,
  AgencyClient,
  AgencyClientRow,
  AgencyCollectionsResponse,
  AgencyFinancePolicy,
  AgencyFinancePolicyResponse,
  AgencySettings,
  AgencyTeamMember,
  ClientInvoiceStatement,
  DEFAULT_AGENCY_SETTINGS,
  EXTRA_SERVICE_PRESETS,
  HybridType,
  InvoicesResponse,
  PricingModel,
} from "./types";
import type { SuiteStatus } from "./AgencySuiteTab";

export const AGENCY_TAB_IDS = [
  "overview",
  "proposals",
  "clients",
  "playbooks",
  "invoices",
  "approvals",
  "activity",
  "archive",
  "suite",
  "visual-identity",
  "settings",
] as const;

const isAgencyTab = (value: string | null | undefined): boolean =>
  Boolean(value) && (AGENCY_TAB_IDS as readonly string[]).includes(value as string);

export const useAgencyDashboardController = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { tab: paramTab } = useParams<{ tab?: string }>();
  const requestedTab = paramTab || searchParams.get("tab") || "overview";
  // A stale or unknown ?tab= must never render an empty workspace.
  const activeTab = isAgencyTab(requestedTab) ? requestedTab : "overview";
  // App entitlements for the tools surface, straight from /agency/overview.
  const [suiteStatus, setSuiteStatus] = useState<SuiteStatus>({});
  const auth = useOptionalAuth();
  const authUser = auth?.user || null;
  const currentUserName = useMemo(() => {
    if (!authUser) return "";
    const name = [authUser.firstName, authUser.lastName].filter(Boolean).join(" ").trim();
    return name || authUser.email || "";
  }, [authUser]);

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AgencySettings>(DEFAULT_AGENCY_SETTINGS);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const currency = settings.billing.currency || DEFAULT_AGENCY_SETTINGS.billing.currency;
  const currentMonthString = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthString);

  // Overview metrics
  const [overview, setOverview] = useState({
    totalClients: 0,
    activeClients: 0,
    totalBudget: 0,
    totalSpend: 0,
    totalRetainers: 0,
    totalAgencyRevenue: 0,
    unpaidInvoicesCount: 0,
    totalUncollected: 0,
    pendingApprovals: 0,
    expectedPacingPercent: 0,
    currentDay: 1,
    daysInMonth: 30,
    totalExpenses: 0,
    totalProfit: 0,
    profitMarginPct: 0,
    forecastRevenue: 0,
    forecastSpend: 0,
    pacingNowPercent: 0,
  });

  /** صفوف العملاء من السيرفر: إيراد/مصروف/هامش/صحة/أهداف (C1–C3). */
  const [clientRows, setClientRows] = useState<AgencyClientRow[]>([]);
  /** فريق الشركة لاختيار مسؤول لكل عميل + فلتر «عملائي». */
  const [teamMembers, setTeamMembers] = useState<AgencyTeamMember[]>([]);
  const [onlyMine, setOnlyMine] = useState(false);

  const [clients, setClients] = useState<AgencyClient[]>([]);
  const [approvals, setApprovals] = useState<AgencyApproval[]>([]);
  const [invoicesData, setInvoicesData] = useState<InvoicesResponse | null>(null);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<ClientInvoiceStatement | null>(null);

  // ربط الخزينة: سياسة + حالات الترحيل (قراءة فقط لحد ما المستخدم يأكّد)
  const [financePolicyState, setFinancePolicyState] = useState<AgencyFinancePolicyResponse | null>(null);
  const [collections, setCollections] = useState<AgencyCollectionsResponse | null>(null);
  const [financePolicyOpen, setFinancePolicyOpen] = useState(false);
  const [financeSaving, setFinanceSaving] = useState(false);

  // Client modal state
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<AgencyClient | null>(null);
  const [clientForm, setClientForm] = useState({
    name: "",
    contactPerson: "",
    email: "",
    phone: "",
    pricingModel: "RETAINER" as PricingModel,
    baseRetainer: 0,
    pricingRate: 0,
    feePerOrder: 0,
    feePerItem: 0,
    hybridType: "PERCENT_SPEND" as HybridType,
    monthlyBudget: 0,
    currentSpend: 0,
    monthlySales: 0,
    monthlyOrders: 0,
    monthlyUnits: 0,
    isOffPlatform: false,
    adAccountId: "",
    status: "active" as const,
    ownerId: "",
    ownerName: "",
    targetRoas: 0,
    targetCpa: 0,
    acquisitionSource: "",
    notes: "",
    blueprintId: "",
    autoRunAudit: false,
  });

  // Performance Log Modal State
  const [perfModalOpen, setPerfModalOpen] = useState(false);
  const [selectedClientForPerf, setSelectedClientForPerf] = useState<AgencyClient | null>(null);

  // Extra Service Modal State
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [selectedClientForExtra, setSelectedClientForExtra] = useState<AgencyClient | null>(null);
  const [extraForm, setExtraForm] = useState({
    month: currentMonthString,
    category: "LOGO_DESIGN",
    title: "تصميم لوجو وهوية بصرية كاملة",
    amount: 3500,
    date: new Date().toISOString().slice(0, 10),
    notes: "",
  });

  // Approval modal state
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvalForm, setApprovalForm] = useState({
    clientId: "",
    title: "",
    mediaUrl: "",
    copyText: "",
    platform: "facebook",
    campaignName: "",
  });

  // Search filter
  const [searchTerm, setSearchTerm] = useState("");
  const [appInactiveNotice, setAppInactiveNotice] = useState<string | null>(null);

  // Pagination for clients
  const [clientPage, setClientPage] = useState(1);
  const CLIENTS_PER_PAGE = 50;

  // Media upload for approvals
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const getArabicMonthName = useCallback((monthStr: string) => {
    try {
      const [y, m] = monthStr.split("-").map(Number);
      if (!y || !m) return monthStr;
      const d = new Date(y, m - 1, 1);
      return d.toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
    } catch {
      return monthStr;
    }
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [ovRes, clRes, apRes, stRes] = await Promise.all([
        apiClient.get("/agency/overview", { _skipErrorToast: true } as any),
        apiClient.get("/agency/clients", { _skipErrorToast: true } as any),
        apiClient.get("/agency/approvals", { _skipErrorToast: true } as any),
        apiClient.get("/agency/settings", { _skipErrorToast: true } as any),
      ]);

      apiClient
        .get<{ success?: boolean; data?: AgencyTeamMember[] }>("/agency/team", {
          _skipErrorToast: true,
        } as any)
        .then((teamRes) => {
          if (teamRes.data?.success && Array.isArray(teamRes.data.data)) {
            setTeamMembers(teamRes.data.data);
          }
        })
        .catch(() => {
          /* الفريق مش متاح — باقي الشاشة شغالة */
        });

      if (stRes.data?.success && stRes.data.data?.settings) {
        setSettings({ ...DEFAULT_AGENCY_SETTINGS, ...stRes.data.data.settings });
      }

      if (ovRes.data?.success) {
        setAppInactiveNotice(null);
        setSuiteStatus((ovRes.data.data?.suiteStatus as SuiteStatus) || {});
        const m = ovRes.data.data?.metrics || {};
        setOverview({
          totalClients: Number(m.totalClients) || 0,
          activeClients: Number(m.activeClients) || 0,
          totalBudget: Number(m.totalBudget) || 0,
          totalSpend: Number(m.totalSpend) || 0,
          totalRetainers: Number(m.totalRetainers) || 0,
          totalAgencyRevenue: Number(m.totalAgencyRevenue) || 0,
          unpaidInvoicesCount: Number(m.unpaidInvoicesCount) || 0,
          totalUncollected: Number(m.totalUncollected) || 0,
          pendingApprovals: Number(m.pendingApprovals) || 0,
          expectedPacingPercent: Number(m.expectedPacingPercent) || 0,
          currentDay: Number(m.currentDay) || 1,
          daysInMonth: Number(m.daysInMonth) || 30,
          totalExpenses: Number(m.totalExpenses) || 0,
          totalProfit: Number(m.totalProfit) || 0,
          profitMarginPct: Number(m.profitMarginPct) || 0,
          forecastRevenue: Number(m.forecastRevenue) || 0,
          forecastSpend: Number(m.forecastSpend) || 0,
          pacingNowPercent: Number(m.pacingNowPercent) || 0,
        });
        if (Array.isArray(ovRes.data.data?.clientRows)) {
          setClientRows(ovRes.data.data.clientRows);
        }
      }

      if (clRes.data?.success && Array.isArray(clRes.data.data)) {
        setClients(
          clRes.data.data.map((c: any) => ({
            ...c,
            pricingModel: c.pricingModel || "RETAINER",
            baseRetainer: Number(c.baseRetainer ?? c.monthlyRetainer) || 0,
            monthlyBudget: Number(c.monthlyBudget) || 0,
            currentSpend: Number(c.currentSpend) || 0,
            status: (c.status || "active").toLowerCase(),
          })),
        );
      }

      if (apRes.data?.success && Array.isArray(apRes.data.data)) {
        setApprovals(apRes.data.data);
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || "";
      if (err.response?.status === 403 || msg.includes("هذه الميزة تتطلب تفعيل")) {
        setAppInactiveNotice(msg || "هذه الميزة تتطلب تفعيل تطبيق: إدارة وكالات التسويق");
      } else {
        toast.error(msg || "تعذر تحميل بيانات الوكالة");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchInvoices = useCallback(async (monthToFetch = selectedMonth) => {
    try {
      setInvoicesLoading(true);
      const res = await apiClient.get(`/agency/invoices?month=${monthToFetch}`, {
        _skipErrorToast: true,
      } as any);
      if (res.data?.success) {
        setInvoicesData(res.data.data);
      }
    } catch (err: any) {
      if (err.response?.status === 403) return;
      toast.error(err.response?.data?.message || "فشل جلب فواتير الوكالة");
    } finally {
      setInvoicesLoading(false);
    }
  }, [selectedMonth]);

  /** حالة الربط بالخزينة — قراءة فقط، ومابتكسرش الشاشة لو الأداة مش مفعّلة. */
  const fetchFinance = useCallback(async () => {
    try {
      const [policyRes, collectionsRes] = await Promise.all([
        apiClient.get("/agency/finance/policy", { _skipErrorToast: true } as any),
        apiClient.get("/agency/finance/collections", { _skipErrorToast: true } as any),
      ]);
      if (policyRes.data?.success) setFinancePolicyState(policyRes.data.data);
      if (collectionsRes.data?.success) setCollections(collectionsRes.data.data);
    } catch (err: any) {
      if (err?.response?.status !== 403) {
        console.error("Failed to load agency finance state", err);
      }
      setFinancePolicyState(null);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (activeTab === "invoices") {
      fetchInvoices(selectedMonth);
      fetchFinance();
    }
    if (activeTab === "settings") {
      fetchFinance();
    }
  }, [activeTab, selectedMonth, fetchInvoices, fetchFinance]);

  const handleTabChange = useCallback(
    (val: string) => {
      if (paramTab) {
        navigate(`/agency/${val}`);
      } else {
        setSearchParams({ tab: val });
      }
    },
    [paramTab, navigate, setSearchParams],
  );

  const handleOpenFormalInvoice = useCallback((stmt: ClientInvoiceStatement) => {
    setSelectedInvoice(stmt);
    setInvoiceModalOpen(true);
  }, []);

  const handleOpenFormalInvoiceFromClient = useCallback(
    async (client: AgencyClient) => {
      let stmt = invoicesData?.statements?.find((s) => s.clientId === client.id);
      if (!stmt) {
        try {
          setInvoicesLoading(true);
          const res = await apiClient.get(`/agency/invoices?month=${selectedMonth}`);
          if (res.data?.success) {
            setInvoicesData(res.data.data);
            stmt = res.data.data?.statements?.find((s: any) => s.clientId === client.id);
          }
        } catch (err: any) {
          console.error("Failed to fetch invoices for client statement", err);
        } finally {
          setInvoicesLoading(false);
        }
      }

      if (stmt) {
        setSelectedInvoice(stmt);
      } else {
        setSelectedInvoice(calculateClientStatement(client, selectedMonth, currency));
      }
      setInvoiceModalOpen(true);
    },
    [currency, invoicesData?.statements, selectedMonth],
  );

  const handleOpenNewClient = useCallback(() => {
    setEditingClient(null);
    setClientForm({
      name: "",
      contactPerson: "",
      email: "",
      phone: "",
      pricingModel: "RETAINER",
      baseRetainer: 0,
      pricingRate: 0,
      feePerOrder: 0,
      feePerItem: 0,
      hybridType: "PERCENT_SPEND",
      monthlyBudget: 0,
      currentSpend: 0,
      monthlySales: 0,
      monthlyOrders: 0,
      monthlyUnits: 0,
      isOffPlatform: false,
      adAccountId: "",
      status: "active",
      ownerId: authUser?.id || "",
      ownerName: currentUserName,
      targetRoas: 0,
      targetCpa: 0,
      acquisitionSource: "",
      notes: "",
      blueprintId: "",
      autoRunAudit: false,
    });
    setClientModalOpen(true);
  }, [authUser?.id, currentUserName]);

  const handleOpenEditClient = useCallback((c: AgencyClient) => {
    setEditingClient(c);
    setClientForm({
      name: c.name,
      contactPerson: c.contactPerson || "",
      email: c.email || "",
      phone: c.phone || "",
      pricingModel: c.pricingModel || "RETAINER",
      baseRetainer: c.baseRetainer || 0,
      pricingRate: c.pricingRate || 10,
      feePerOrder: c.feePerOrder || 25,
      feePerItem: c.feePerItem || 15,
      hybridType: c.hybridType || "PERCENT_SPEND",
      monthlyBudget: c.monthlyBudget || 0,
      currentSpend: c.currentSpend || 0,
      monthlySales: c.monthlySales || 0,
      monthlyOrders: c.monthlyOrders || 0,
      monthlyUnits: c.monthlyUnits || 0,
      isOffPlatform: Boolean(c.isOffPlatform),
      adAccountId: c.adAccountId || "",
      status: c.status,
      ownerId: c.ownerId || "",
      ownerName: c.ownerName || "",
      targetRoas: Number(c.targets?.roas) || 0,
      targetCpa: Number(c.targets?.cpa) || 0,
      acquisitionSource: c.acquisitionSource || "",
      notes: c.notes || "",
      blueprintId: "",
      autoRunAudit: false,
    });
    setClientModalOpen(true);
  }, []);

  const handleSaveClient = useCallback(async () => {
    if (!clientForm.name.trim()) {
      toast.error("اسم العميل مطلوب");
      return;
    }

    try {
      const { targetRoas, targetCpa, blueprintId, autoRunAudit, ...rest } = clientForm;
      const payload = { ...rest, targets: { roas: targetRoas, cpa: targetCpa } };
      if (editingClient) {
        const res = await apiClient.put(`/agency/clients/${editingClient.id}`, payload);
        if (res.data?.success) {
          toast.success("تم تحديث بيانات العميل بنجاح");
          setClientModalOpen(false);
          fetchData();
          if (activeTab === "invoices") fetchInvoices(selectedMonth);
        }
      } else {
        const res = await apiClient.post("/agency/clients", payload);
        if (res.data?.success) {
          const createdId = res.data?.data?.id;
          const extras: string[] = [];
          if (createdId && blueprintId) {
            try {
              await apiClient.post(`/agency/clients/${createdId}/apply-blueprint`, {
                blueprintId,
                syncMode: "LINKED",
                autoProvision: true,
              });
              extras.push("تم تطبيق قالب الوكالة وتجهيز المساحة");
            } catch {
              extras.push("تعذر تطبيق القالب تلقائياً (يمكنك تطبيقه من تبويب القوالب)");
            }
          }
          if (createdId && autoRunAudit) {
            try {
              await apiClient.post(`/agency/clients/${createdId}/onboarding-audit`, { days: 30 });
              extras.push("تم الفحص الأولي 30 يوم");
            } catch {
              // optional
            }
          }
          toast.success(
            extras.length > 0
              ? `تم إضافة العميل بنجاح · ${extras.join(" · ")}`
              : "تم إضافة العميل بنجاح",
          );
          setClientModalOpen(false);
          fetchData();
          if (activeTab === "invoices") fetchInvoices(selectedMonth);
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل في حفظ العميل");
    }
  }, [clientForm, editingClient, fetchData, activeTab, fetchInvoices, selectedMonth]);

  const handleDeleteClient = useCallback(
    async (id: string, name: string) => {
      if (
        !window.confirm(
          `أرشفة العميل "${name}"؟\nهيتنقل للأرشيف ويتحذف نهائيًا تلقائيًا بعد 30 يوم، وتقدر ترجّعه في أي وقت من تاب الأرشيف.`,
        )
      )
        return;
      try {
        const res = await apiClient.delete(`/agency/clients/${id}`);
        if (res.data?.success) {
          toast.success(res.data?.message || "تمت أرشفة العميل");
          fetchData();
          if (activeTab === "invoices") fetchInvoices(selectedMonth);
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل أرشفة العميل");
      }
    },
    [fetchData, activeTab, fetchInvoices, selectedMonth],
  );

  const handleOpenPerfModal = useCallback((client: AgencyClient) => {
    setSelectedClientForPerf(client);
    setPerfModalOpen(true);
  }, []);

  const handleOpenExtraModal = useCallback(
    (client: AgencyClient) => {
      setSelectedClientForExtra(client);
      setExtraForm({
        month: selectedMonth,
        category: "LOGO_DESIGN",
        title: "تصميم لوجو وهوية بصرية كاملة",
        amount: 3500,
        date: new Date().toISOString().slice(0, 10),
        notes: "",
      });
      setExtraModalOpen(true);
    },
    [selectedMonth],
  );

  const handleSelectPresetCategory = useCallback((cat: string) => {
    const preset = EXTRA_SERVICE_PRESETS.find((p) => p.category === cat);
    if (preset) {
      setExtraForm((prev) => ({
        ...prev,
        category: preset.category,
        title: preset.title,
        amount: preset.defaultAmount,
      }));
    }
  }, []);

  const handleSaveExtraService = useCallback(async () => {
    if (!selectedClientForExtra) return;
    if (!extraForm.title.trim()) {
      toast.error("عنوان الخدمة أو المصروف مطلوب");
      return;
    }
    if (Number(extraForm.amount) <= 0) {
      toast.error("المبلغ يجب أن يكون أكبر من صفر");
      return;
    }

    try {
      const res = await apiClient.post(
        `/agency/clients/${selectedClientForExtra.id}/extra-services`,
        extraForm,
      );
      if (res.data?.success) {
        toast.success("تم إضافة البند الإضافي بنجاح");
        setExtraModalOpen(false);
        fetchData();
        fetchInvoices(selectedMonth);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل إضافة البند الإضافي");
    }
  }, [selectedClientForExtra, extraForm, fetchData, fetchInvoices, selectedMonth]);

  const handleDeleteExtraService = useCallback(
    async (clientId: string, serviceId: string) => {
      if (!window.confirm("هل أنت متأكد من حذف هذا البند من الفاتورة؟")) return;
      try {
        const res = await apiClient.delete(
          `/agency/clients/${clientId}/extra-services/${serviceId}`,
        );
        if (res.data?.success) {
          toast.success("تم حذف البند الإضافي");
          fetchData();
          fetchInvoices(selectedMonth);
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل في الحذف");
      }
    },
    [fetchData, fetchInvoices, selectedMonth],
  );

  const handleToggleInvoicePaid = useCallback(
    async (clientId: string, currentPaid: boolean) => {
      try {
        const res = await apiClient.patch(
          `/agency/clients/${clientId}/invoices/${selectedMonth}/status`,
          {
            isPaid: !currentPaid,
          },
        );
        if (res.data?.success) {
          toast.success(res.data.message);
          fetchInvoices(selectedMonth);
          fetchData();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل تحديث حالة السداد");
      }
    },
    [selectedMonth, fetchInvoices, fetchData],
  );

  const handleSaveSettings = useCallback(async (next: AgencySettings) => {
    setSettingsSaving(true);
    try {
      const res = await apiClient.put("/agency/settings", next);
      if (res.data?.success) {
        const saved = res.data.data?.settings;
        if (saved) setSettings({ ...DEFAULT_AGENCY_SETTINGS, ...saved });
        toast.success("تم حفظ إعدادات الوكالة");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل حفظ إعدادات الوكالة");
    } finally {
      setSettingsSaving(false);
    }
  }, []);

  const handleSaveFinancePolicy = useCallback(
    async (patch: Partial<AgencyFinancePolicy>) => {
      setFinanceSaving(true);
      try {
        const res = await apiClient.put("/agency/finance/policy", patch);
        if (res.data?.success) {
          toast.success("تم حفظ إعدادات الربط المالي");
          setFinancePolicyOpen(false);
          await Promise.all([fetchFinance(), fetchInvoices(selectedMonth)]);
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل حفظ إعدادات الربط المالي");
      } finally {
        setFinanceSaving(false);
      }
    },
    [fetchFinance, fetchInvoices, selectedMonth],
  );

  const handleConfirmCollection = useCallback(
    async (paymentId: string) => {
      try {
        const res = await apiClient.post(`/agency/finance/collections/${paymentId}/confirm`);
        if (res.data?.success) {
          toast.success("تم ترحيل التحصيل للخزينة");
          await Promise.all([fetchFinance(), fetchInvoices(selectedMonth)]);
        }
      } catch (err: any) {
        const code = err.response?.data?.code;
        if (code === "NO_TREASURY_ACCOUNT") {
          toast.error("مفيش حساب خزينة نشط — فعّل أداة الخزينة الأول");
        } else if (code === "ALREADY_POSTED") {
          toast.info("الدفعة مُرحّلة بالفعل");
          await Promise.all([fetchFinance(), fetchInvoices(selectedMonth)]);
        } else {
          toast.error(err.response?.data?.message || "فشل ترحيل التحصيل");
        }
      }
    },
    [fetchFinance, fetchInvoices, selectedMonth],
  );

  const handleVoidCollection = useCallback(
    async (paymentId: string) => {
      try {
        const res = await apiClient.post(`/agency/finance/collections/${paymentId}/void`, {
          reason: "رفض الترحيل من شاشة الوكالة",
        });
        if (res.data?.success) {
          toast.success("تم رفض ترحيل الدفعة");
          await Promise.all([fetchFinance(), fetchInvoices(selectedMonth)]);
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل رفض الترحيل");
      }
    },
    [fetchFinance, fetchInvoices, selectedMonth],
  );

  const handleRetryCollection = useCallback(
    async (paymentId: string) => {
      try {
        const res = await apiClient.post(`/agency/finance/collections/${paymentId}/retry`);
        const status = res.data?.data?.status;
        if (res.data?.success && status === "POSTED") {
          toast.success("تم ترحيل الدفعة للخزينة");
        } else if (res.data?.data?.guard) {
          toast.error(`الدفعة محتاجة مراجعة: ${res.data.data.guard}`);
        } else {
          toast.info("تمت المحاولة — راجع حالة الدفعة");
        }
        await Promise.all([fetchFinance(), fetchInvoices(selectedMonth)]);
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل إعادة محاولة الترحيل");
      }
    },
    [fetchFinance, fetchInvoices, selectedMonth],
  );

  const handleShareInvoiceWhatsApp = useCallback(
    (stmt: ClientInvoiceStatement) => {
      const lines = generateWhatsAppInvoiceMessage(stmt, currency);
      const phone = stmt.phone ? stmt.phone.replace(/[^0-9]/g, "") : "";
      const formattedPhone = phone.startsWith("0") ? `2${phone}` : phone;

      if (formattedPhone) {
        window.open(
          `https://wa.me/${formattedPhone}?text=${encodeURIComponent(lines)}`,
          "_blank",
        );
      } else {
        navigator.clipboard.writeText(lines);
        toast.success("تم نسخ تفاصيل الفاتورة للحافظة لمشاركتها عبر الواتساب!");
      }
    },
    [currency],
  );

  const handleDownloadInvoice = useCallback(
    async (stmt: ClientInvoiceStatement, format: InvoiceExportFormat) => {
      try {
        await downloadInvoiceFile(stmt, format, settings.billing.invoicePrefix);
        toast.success(format === "pdf" ? "تم تصدير الفاتورة PDF" : "تم تصدير الفاتورة Excel");
      } catch (err: any) {
        toast.error(err?.response?.data?.message || "فشل تصدير الفاتورة");
      }
    },
    [],
  );

  const handleExportInvoices = useCallback(
    async (format: InvoiceExportFormat) => {
      try {
        await downloadInvoicesFile(format, selectedMonth);
        toast.success(
          format === "pdf" ? "تم تصدير فواتير الشهر PDF" : "تم تصدير فواتير الشهر Excel",
        );
      } catch (err: any) {
        toast.error(err?.response?.data?.message || "فشل تصدير الفواتير");
      }
    },
    [selectedMonth],
  );

  const handleCopyInvoiceLink = useCallback(async (stmt: ClientInvoiceStatement) => {
    try {
      const url = await createInvoiceShareLink(stmt.clientId, stmt.month);
      await navigator.clipboard.writeText(url);
      toast.success("تم نسخ رابط الفاتورة — يفتح للعميل بدون تسجيل دخول");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل توليد رابط الفاتورة");
    }
  }, []);

  const handleUploadMediaFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        setIsUploadingMedia(true);
        const formData = new FormData();
        formData.append("files", file);
        formData.append("image", file);
        const res = await apiClient.post("/upload/media", formData, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 60000,
        });
        if (res.data?.success && (res.data.data?.url || res.data.data?.fullUrl)) {
          const url = res.data.data.fullUrl || res.data.data.url;
          setApprovalForm((prev) => ({ ...prev, mediaUrl: url }));
          toast.success("تم رفع ملف التصميم / الفيديو بنجاح!");
        } else {
          const fallbackUrl = URL.createObjectURL(file);
          setApprovalForm((prev) => ({ ...prev, mediaUrl: fallbackUrl }));
          toast.info("تم اعتماد الملف للمعاينة المباشرة");
        }
      } catch {
        const fallbackUrl = URL.createObjectURL(file);
        setApprovalForm((prev) => ({ ...prev, mediaUrl: fallbackUrl }));
        toast.info("تم اعتماد الملف للمعاينة المباشرة");
      } finally {
        setIsUploadingMedia(false);
      }
    },
    [],
  );

  const handleOpenNewApproval = useCallback(() => {
    if (clients.length === 0) {
      toast.info("يرجى إضافة عميل أولاً قبل إنشاء طلب موافقة له");
      handleOpenNewClient();
      return;
    }
    setApprovalForm({
      clientId: clients[0].id,
      title: "",
      mediaUrl: "",
      copyText: "",
      platform: "facebook",
      campaignName: "",
    });
    setApprovalModalOpen(true);
  }, [clients, handleOpenNewClient]);

  const shareApprovalWhatsApp = useCallback(
    (item: AgencyApproval) => {
      const client = clients.find((c) => c.id === item.clientId);
      const token = item.shareToken || item.publicToken;
      const fullUrl = `${window.location.origin}/agency/client-portal/${token}`;
      const text = encodeURIComponent(
        `مرحباً ${client?.name || ""}\nفريق وكالة التسويق يشارك معكم مسودة: "${item.title}" للمراجعة والاعتماد.\n\nرابط المعاينة والموافقة بضغطة زر:\n${fullUrl}`,
      );
      const phone = client?.phone ? client.phone.replace(/[^0-9]/g, "") : "";
      const formatted = phone.startsWith("0") ? `2${phone}` : phone;
      if (formatted) {
        window.open(`https://wa.me/${formatted}?text=${text}`, "_blank");
      } else {
        window.open(`https://wa.me/?text=${text}`, "_blank");
      }
    },
    [clients],
  );

  const handleSaveApproval = useCallback(async () => {
    if (!approvalForm.title.trim()) {
      toast.error("عنوان الحملة أو التصميم مطلوب");
      return;
    }
    try {
      const res = await apiClient.post("/agency/approvals", approvalForm);
      if (res.data?.success) {
        toast.success("تم إنشاء طلب الموافقة وتوليد الرابط العام");
        setApprovalModalOpen(false);
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل في حفظ طلب الموافقة");
    }
  }, [approvalForm, fetchData]);

  /** نقل عنصر من المراجعة الداخلية للعميل — الرابط العام مايشتغلش قبل الخطوة دي. */
  const handleSendApprovalToClient = useCallback(
    async (approvalId: string) => {
      try {
        const res = await apiClient.put(`/agency/approvals/${approvalId}`, {
          status: "CLIENT_REVIEW",
        });
        if (res.data?.success) {
          toast.success("تم إرسال التصميم للعميل — الرابط بقى شغّال");
          fetchData();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل إرسال التصميم للعميل");
      }
    },
    [fetchData],
  );

  /** جولة جديدة على عنصر مطلوب تعديلاته — ترجع للمراجعة الداخلية بنسخة جديدة. */
  const handleNewApprovalRound = useCallback(
    async (approvalId: string) => {
      try {
        const res = await apiClient.put(`/agency/approvals/${approvalId}`, { action: "NEW_ROUND" });
        if (res.data?.success) {
          toast.success("جولة جديدة — رجع للمراجعة الداخلية");
          fetchData();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل إنشاء جولة جديدة");
      }
    },
    [fetchData],
  );

  const handleDeleteApproval = useCallback(
    async (id: string) => {
      if (!window.confirm("أرشفة طلب الموافقة؟\nهيتحذف نهائيًا تلقائيًا بعد 30 يوم، وتقدر ترجّعه من تاب الأرشيف."))
        return;
      try {
        const res = await apiClient.delete(`/agency/approvals/${id}`);
        if (res.data?.success) {
          toast.success(res.data?.message || "تمت أرشفة طلب الموافقة");
          fetchData();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل في الأرشفة");
      }
    },
    [fetchData],
  );

  const copyApprovalLink = useCallback((token?: string) => {
    if (!token) return;
    const fullUrl = `${window.location.origin}/agency/client-portal/${token}`;
    navigator.clipboard.writeText(fullUrl);
    toast.success("تم نسخ رابط بوابة العميل للموافقة!");
  }, []);

  /**
   * أجرة كل عميل للشهر المحدد. السيرفر بقى يبعت `statement` بنفس حاسبة الفواتير،
   * فبنستخدمه لما يكون لنفس الشهر. لو الشهر مختلف (تبديل من الشاشة) بنرجع للحساب
   * المحلي مؤقتًا لحد ما الداتا تتحدّث — النتيجة واحدة في الحالتين.
   */
  const feeByClient = useMemo(() => {
    const map: Record<string, number> = {};
    for (const client of clients) {
      const serverTotal =
        client.statement && client.statement.month === selectedMonth
          ? Number(client.statement.totalAmount)
          : Number.NaN;
      map[client.id] = Number.isFinite(serverTotal)
        ? serverTotal
        : calculateClientStatement(client, selectedMonth, currency).totalAmount;
    }
    return map;
  }, [clients, selectedMonth, currency]);

  /** ترتيب "الاحتياج للانتباه": متجاوز الميزانية ← نشط ← محتمل ← متوقف ← مكتمل. */
  const attentionRank = useCallback(
    (client: AgencyClient) => {
      const budget = Number(client.monthlyBudget) || 0;
      const spend = Number(client.currentSpend) || 0;
      if (budget > 0 && spend > budget) return 0;
      switch (client.status) {
        case "active":
          return 1;
        case "lead":
          return 2;
        case "paused":
          return 3;
        case "completed":
          return 4;
        default:
          return 5;
      }
    },
    [],
  );

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const scoped = onlyMine && authUser?.id
      ? clients.filter((c) => c.ownerId === authUser.id)
      : clients;
    const matched = !q
      ? scoped
      : scoped.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (c.email && c.email.toLowerCase().includes(q)) ||
            (c.adAccountId && c.adAccountId.toLowerCase().includes(q)),
        );
    return [...matched].sort(
      (a, b) => attentionRank(a) - attentionRank(b) || a.name.localeCompare(b.name, "ar"),
    );
  }, [clients, searchTerm, attentionRank, onlyMine, authUser?.id]);

  const totalClientPages = Math.ceil(filteredClients.length / CLIENTS_PER_PAGE) || 1;
  const paginatedClients = useMemo(() => {
    const start = (clientPage - 1) * CLIENTS_PER_PAGE;
    return filteredClients.slice(start, start + CLIENTS_PER_PAGE);
  }, [filteredClients, clientPage]);

  return {
    activeTab,
    suiteStatus,
    loading,
    currency,
    settings,
    settingsSaving,
    handleSaveSettings,
    selectedMonth,
    setSelectedMonth,
    overview,
    clientRows,
    teamMembers,
    onlyMine,
    setOnlyMine,
    clients,
    approvals,
    invoicesData,
    invoicesLoading,
    invoiceModalOpen,
    setInvoiceModalOpen,
    selectedInvoice,
    clientModalOpen,
    setClientModalOpen,
    editingClient,
    clientForm,
    setClientForm,
    perfModalOpen,
    setPerfModalOpen,
    selectedClientForPerf,
    extraModalOpen,
    setExtraModalOpen,
    selectedClientForExtra,
    extraForm,
    setExtraForm,
    approvalModalOpen,
    setApprovalModalOpen,
    approvalForm,
    setApprovalForm,
    searchTerm,
    setSearchTerm,
    appInactiveNotice,
    clientPage,
    setClientPage,
    totalClientPages,
    paginatedClients,
    filteredClients,
    feeByClient,
    isUploadingMedia,
    fileInputRef,
    getArabicMonthName,
    fetchData,
    fetchInvoices,
    handleTabChange,
    handleOpenFormalInvoice,
    handleOpenFormalInvoiceFromClient,
    handleOpenNewClient,
    handleOpenEditClient,
    handleSaveClient,
    handleDeleteClient,
    handleOpenPerfModal,
    handleOpenExtraModal,
    handleSelectPresetCategory,
    handleSaveExtraService,
    handleDeleteExtraService,
    handleToggleInvoicePaid,
    financePolicyState,
    collections,
    financePolicyOpen,
    setFinancePolicyOpen,
    financeSaving,
    fetchFinance,
    handleSaveFinancePolicy,
    handleConfirmCollection,
    handleRetryCollection,
    handleVoidCollection,
    handleShareInvoiceWhatsApp,
    handleDownloadInvoice,
    handleExportInvoices,
    handleCopyInvoiceLink,
    handleUploadMediaFile,
    handleOpenNewApproval,
    shareApprovalWhatsApp,
    handleSaveApproval,
    handleSendApprovalToClient,
    handleNewApprovalRound,
    handleDeleteApproval,
    copyApprovalLink,
    navigate,
  };
};

export type AgencyDashboardController = ReturnType<
  typeof useAgencyDashboardController
>;
