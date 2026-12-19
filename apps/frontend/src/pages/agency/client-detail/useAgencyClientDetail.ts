import React from "react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import {
  AgencyApproval,
  AgencyClient,
  ClientInvoiceStatement,
  EXTRA_SERVICE_PRESETS,
  InvoicesResponse,
} from "../dashboard/types";
import { calculateClientStatement } from "../dashboard/invoiceCalculations";
import type { PaymentForm } from "./AgencyPaymentDialog";
import type { ExpenseForm } from "./ClientExpenseDialog";

const currentMonth = () => new Date().toISOString().slice(0, 7);
/** fallback للاختبارات/الشاشات قبل تحميل الإعدادات — المصدر الحقيقي settings.billing.currency */
export const AGENCY_CURRENCY = "ج.م";

const todayForMonth = (month: string) => {
  const today = new Date().toISOString().slice(0, 10);
  return today.startsWith(month) ? today : `${month}-01`;
};

const blankExpenseForm = (month: string): ExpenseForm => ({
  month,
  date: todayForMonth(month),
  category: "FREELANCER",
  title: "",
  amount: 0,
  notes: "",
  kind: "EXPENSE",
  paidFromTreasury: false,
  fundType: "FEES",
});

export interface ExtraForm {
  month: string;
  category: string;
  title: string;
  amount: number;
  date: string;
  notes: string;
}

const blankExtraForm = (month: string): ExtraForm => ({
  month,
  category: "LOGO_DESIGN",
  title: "",
  amount: 0,
  date: "",
  notes: "",
});

/** initialMonth: الشهر من الرابط (?month=YYYY-MM) — لو مش موجود نبدأ بالشهر الحالي. */
export function useAgencyClientDetail(
  clientId: string | undefined,
  initialMonth?: string,
) {
  const [loading, setLoading] = React.useState(true);
  const [clients, setClients] = React.useState<AgencyClient[]>([]);
  const [approvals, setApprovals] = React.useState<AgencyApproval[]>([]);
  const [invoicesData, setInvoicesData] = React.useState<InvoicesResponse | null>(null);
  const [selectedMonth, setSelectedMonth] = React.useState(initialMonth || currentMonth());
  const [currency, setCurrency] = React.useState<string>(AGENCY_CURRENCY);
  const [invoicePrefix, setInvoicePrefix] = React.useState<string>("INV");
  const [perfOpen, setPerfOpen] = React.useState(false);
  const [extraOpen, setExtraOpen] = React.useState(false);
  const [extraForm, setExtraForm] = React.useState<ExtraForm>(blankExtraForm(currentMonth()));
  const [savingExtra, setSavingExtra] = React.useState(false);
  const [paymentOpen, setPaymentOpen] = React.useState(false);
  const [savingPayment, setSavingPayment] = React.useState(false);
  const [expenseOpen, setExpenseOpen] = React.useState(false);
  const [savingExpense, setSavingExpense] = React.useState(false);
  const [expenseForm, setExpenseForm] = React.useState<ExpenseForm>(blankExpenseForm(currentMonth()));
  const [paymentForm, setPaymentForm] = React.useState<PaymentForm>({
    month: currentMonth(),
    amount: 0,
    method: 'CASH',
    kind: 'INVOICE',
    date: new Date().toISOString().slice(0, 10),
    reference: '',
    note: '',
  });

  const client = React.useMemo(
    () => clients.find((c) => c.id === clientId) || null,
    [clients, clientId],
  );

  const load = React.useCallback(async () => {
    try {
      setLoading(true);
      const [clRes, apRes] = await Promise.all([
        apiClient.get("/agency/clients", { _skipErrorToast: true } as any),
        apiClient.get("/agency/approvals", { _skipErrorToast: true } as any),
      ]);
      // العملة من إعدادات الوكالة — نفس مصدر الفواتير والسيرفر، مش ثابت في الكود.
      try {
        const stRes = await apiClient.get<{
          data?: { settings?: { billing?: { currency?: string; invoicePrefix?: string } } };
        }>("/agency/settings", { _skipErrorToast: true } as any);
        const nextCurrency = stRes.data?.data?.settings?.billing?.currency;
        if (nextCurrency) setCurrency(String(nextCurrency));
        const nextPrefix = stRes.data?.data?.settings?.billing?.invoicePrefix;
        if (nextPrefix) setInvoicePrefix(String(nextPrefix).toUpperCase());
      } catch {
        /* الإعدادات مش متاحة — الباقي بيفضل شغال بالافتراضي */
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
      toast.error(err.response?.data?.message || "تعذر تحميل بيانات العميل");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadInvoices = React.useCallback(async (month: string) => {
    try {
      const res = await apiClient.get(`/agency/invoices?month=${month}`, {
        _skipErrorToast: true,
      } as any);
      if (res.data?.success) setInvoicesData(res.data.data);
    } catch {
      setInvoicesData(null);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  React.useEffect(() => {
    if (client) loadInvoices(selectedMonth);
  }, [client, selectedMonth, loadInvoices]);

  /** من واجهة الفواتير لو موجودة، وإلا من نفس دالة الحساب. */
  const statement: ClientInvoiceStatement | null = React.useMemo(() => {
    if (!client) return null;
    // لازم نفس الشهر المختار — قبل كده كان بيلقط أي كشف للعميل فيبان رقم شهر تاني
    const fromApi = invoicesData?.statements?.find(
      (s) => s.clientId === client.id && s.month === selectedMonth,
    );
    return fromApi || calculateClientStatement(client, selectedMonth, currency);
  }, [client, invoicesData, selectedMonth, currency]);

  const clientApprovals = React.useMemo(
    () => approvals.filter((a) => a.clientId === clientId),
    [approvals, clientId],
  );

  const refresh = React.useCallback(async () => {
    await load();
    await loadInvoices(selectedMonth);
  }, [load, loadInvoices, selectedMonth]);

  const deleteDailyLog = React.useCallback(
    async (date: string) => {
      if (!client) return;
      try {
        const res = await apiClient.delete(`/agency/clients/${client.id}/daily-logs/${date}`);
        if (res.data?.success) {
          toast.success(res.data?.message || "تمت أرشفة سجل اليوم");
          await refresh();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل أرشفة سجل اليوم");
      }
    },
    [client, refresh],
  );

  const deleteExtraService = React.useCallback(
    async (serviceId: string) => {
      if (!client) return;
      try {
        const res = await apiClient.delete(
          `/agency/clients/${client.id}/extra-services/${serviceId}`,
        );
        if (res.data?.success) {
          toast.success(res.data?.message || "تمت أرشفة البند الإضافي");
          await refresh();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل أرشفة البند");
      }
    },
    [client, refresh],
  );

  const togglePaid = React.useCallback(
    async (isPaid: boolean) => {
      if (!client) return;
      try {
        // الراوت بيقبل PATCH مش PUT — PUT كان بيرجّع 405
        const res = await apiClient.patch(
          `/agency/clients/${client.id}/invoices/${selectedMonth}/status`,
          { isPaid },
        );
        if (res.data?.success) {
          toast.success(isPaid ? "تم تحصيل الفاتورة" : "تم إرجاع الفاتورة لغير مسددة");
          await loadInvoices(selectedMonth);
          await load();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل تحديث حالة السداد");
      }
    },
    [client, selectedMonth, loadInvoices, load],
  );

  const openExtraDialog = React.useCallback(() => {
    setExtraForm({ ...blankExtraForm(selectedMonth), title: EXTRA_SERVICE_PRESETS[0].title,
      category: EXTRA_SERVICE_PRESETS[0].category,
      amount: EXTRA_SERVICE_PRESETS[0].defaultAmount });
    setExtraOpen(true);
  }, [selectedMonth]);

  const selectPresetCategory = React.useCallback((category: string) => {
    const preset = EXTRA_SERVICE_PRESETS.find((p) => p.category === category);
    setExtraForm((prev) => ({
      ...prev,
      category,
      title: preset ? preset.title : prev.title,
      amount: preset ? preset.defaultAmount : prev.amount,
    }));
  }, []);

  const saveExtraService = React.useCallback(async () => {
    if (!client) return;
    if (!extraForm.title.trim()) {
      toast.error("عنوان الخدمة أو المصروف مطلوب");
      return;
    }
    if (Number(extraForm.amount) <= 0) {
      toast.error("المبلغ يجب أن يكون أكبر من صفر");
      return;
    }
    try {
      setSavingExtra(true);
      const res = await apiClient.post(`/agency/clients/${client.id}/extra-services`, {
        ...extraForm,
        amount: Number(extraForm.amount),
      });
      if (res.data?.success) {
        toast.success("تم إضافة البند الإضافي");
        setExtraOpen(false);
        await refresh();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل إضافة البند");
    } finally {
      setSavingExtra(false);
    }
  }, [client, extraForm, refresh]);

  const copyApprovalLink = React.useCallback((token?: string) => {
    if (!token) return;
    navigator.clipboard.writeText(`${window.location.origin}/agency/client-portal/${token}`);
    toast.success("تم نسخ رابط بوابة العميل");
  }, []);

  const openPaymentDialog = React.useCallback(() => {
    const remaining = statement?.remainingAmount ?? statement?.totalAmount ?? 0;
    // الفاتورة مسددة بالكامل؟ أي مبلغ جديد يبقى دفعة مقدمة — مش تحصيل فاتورة بصفر.
    const isSettled = remaining <= 0;
    setPaymentForm({
      month: selectedMonth,
      amount: isSettled ? 0 : remaining,
      method: 'CASH',
      kind: isSettled ? 'ADVANCE' : 'INVOICE',
      date: new Date().toISOString().slice(0, 10),
      reference: '',
      note: '',
    });
    setPaymentOpen(true);
  }, [selectedMonth, statement]);

  const savePayment = React.useCallback(async () => {
    if (!client) return;
    if (Number(paymentForm.amount) <= 0) {
      toast.error('المبلغ يجب أن يكون أكبر من صفر');
      return;
    }
    try {
      setSavingPayment(true);
      const res = await apiClient.post(`/agency/clients/${client.id}/payments`, {
        ...paymentForm,
        amount: Number(paymentForm.amount),
        month: selectedMonth,
      });
      if (res.data?.success) {
        const treasury = res.data?.treasury;
        if (treasury?.status === 'POSTED') {
          toast.success('تم تسجيل الدفعة وترحيلها للخزينة');
        } else if (treasury?.status === 'PENDING_CONFIRM') {
          toast.success('تم تسجيل الدفعة — بانتظار الترحيل للخزينة');
        } else {
          toast.success('تم تسجيل الدفعة');
        }
        setPaymentOpen(false);
        await refresh();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'فشل تسجيل الدفعة');
    } finally {
      setSavingPayment(false);
    }
  }, [client, paymentForm, selectedMonth, refresh]);

  const deletePayment = React.useCallback(
    async (paymentId: string) => {
      if (!client) return;
      try {
        const res = await apiClient.delete(
          `/agency/clients/${client.id}/payments/${paymentId}`,
        );
        if (res.data?.success) {
          toast.success('تم حذف الدفعة');
          await refresh();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || 'فشل حذف الدفعة');
      }
    },
    [client, refresh],
  );

  const openExpenseDialog = React.useCallback(() => {
    setExpenseForm(blankExpenseForm(selectedMonth));
    setExpenseOpen(true);
  }, [selectedMonth]);

  const saveExpense = React.useCallback(async () => {
    if (!client) return;
    if (!expenseForm.title.trim()) {
      toast.error("اسم المصروف مطلوب");
      return;
    }
    if (Number(expenseForm.amount) <= 0) {
      toast.error("المبلغ يجب أن يكون أكبر من صفر");
      return;
    }
    try {
      setSavingExpense(true);
      const res = await apiClient.post(
        `/agency/clients/${client.id}/expenses`,
        { ...expenseForm, amount: Number(expenseForm.amount) },
        { _skipErrorToast: true } as any,
      );
      if (res.data?.success) {
        const treasury = res.data?.treasury;
        if (treasury?.status === "POSTED") {
          toast.success("تم تسجيل الحركة وترحيلها للخزينة");
        } else if (treasury?.status === "PENDING_CONFIRM") {
          toast.success("تم تسجيل الحركة — بانتظار التأكيد في الخزينة");
        } else if (treasury?.status === "PENDING_RETRY") {
          toast.success("تم تسجيل الحركة — الترحيل هيتم لاحقًا");
        } else {
          toast.success("تم تسجيل الحركة");
        }
        setExpenseOpen(false);
        await refresh();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل تسجيل المصروف");
    } finally {
      setSavingExpense(false);
    }
  }, [client, expenseForm, refresh]);

  const confirmExpense = React.useCallback(
    async (expenseId: string) => {
      if (!client) return;
      try {
        const res = await apiClient.post(
          `/agency/clients/${client.id}/expenses/${expenseId}/confirm`,
          {},
        );
        if (res.data?.success) {
          toast.success(res.data?.message || "تم ترحيل الحركة للخزينة");
          await refresh();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل ترحيل الحركة");
      }
    },
    [client, refresh],
  );

  const deleteExpense = React.useCallback(
    async (expenseId: string) => {
      if (!client) return;
      try {
        const res = await apiClient.delete(`/agency/clients/${client.id}/expenses/${expenseId}`);
        if (res.data?.success) {
          toast.success("تم حذف المصروف");
          await refresh();
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || "فشل حذف المصروف");
      }
    },
    [client, refresh],
  );

  return {
    loading,
    client,
    statement,
    currency,
    invoicePrefix,
    agencyName: invoicesData?.agencyName || null,
    clientApprovals,
    selectedMonth,
    setSelectedMonth,
    perfOpen,
    setPerfOpen,
    extraOpen,
    setExtraOpen,
    extraForm,
    setExtraForm,
    savingExtra,
    openExtraDialog,
    selectPresetCategory,
    saveExtraService,
    deleteDailyLog,
    deleteExtraService,
    togglePaid,
    copyApprovalLink,
    paymentOpen,
    setPaymentOpen,
    paymentForm,
    setPaymentForm,
    savingPayment,
    openPaymentDialog,
    savePayment,
    deletePayment,
    expenseOpen,
    setExpenseOpen,
    expenseForm,
    setExpenseForm,
    savingExpense,
    openExpenseDialog,
    saveExpense,
    confirmExpense,
    deleteExpense,
    refresh,
  };
}

