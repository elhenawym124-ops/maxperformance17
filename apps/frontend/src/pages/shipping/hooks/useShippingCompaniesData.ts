import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { apiClient } from '../../../services/apiClient';
import { envConfig } from '../../../config/environment';
import { MULTI_ACCOUNT_PROVIDERS, isBuiltInShippingCompany, type ShippingCompany } from '../types';
import { useShippingCompanyForm } from './useShippingCompanyForm';
import { getCarrierWebhookPath } from '../utils/carrierWebhookPaths';

export const useShippingCompaniesData = () => {
  const [companies, setCompanies] = useState<ShippingCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);

  // Search & Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modeFilter, setModeFilter] = useState<string>('ALL');

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { all: 'true' };
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      if (modeFilter !== 'ALL') params.integrationMode = modeFilter;

      const res = await apiClient.get('/shipping-companies', { params });
      if (res.data?.success) {
        setCompanies(res.data.data || []);
      }
    } catch (err: unknown) {
      console.error('Failed to load shipping companies:', err);
      toast.error('تعذر تحميل قائمة شركات الشحن');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, modeFilter]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  const formOps = useShippingCompanyForm(fetchCompanies);

  const handleToggleActive = async (company: ShippingCompany, e: React.MouseEvent) => {
    e.stopPropagation();
    setTogglingId(company.id);
    try {
      const res: any = await apiClient.patch(`/shipping-companies/${company.id}/toggle`, {
        isActive: !company.isActive,
      });
      if (res.data?.success) {
        toast.success(
          company.isActive ? `تم إيقاف ${company.name}` : `تم تفعيل ${company.name} للعمل`
        );
        await fetchCompanies();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'حدث خطأ أثناء تغيير الحالة');
    } finally {
      setTogglingId(null);
    }
  };

  const handleSetDefaultAccount = async (company: ShippingCompany, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setSettingDefaultId(company.id);
    try {
      const res: any = await apiClient.post(`/shipping-companies/${company.id}/default-account`);
      if (res.data?.success) {
        toast.success(res.data?.message || `تم تعيين ${company.name} كحساب افتراضي`);
        await fetchCompanies();
      } else {
        toast.error(res.data?.error || res.data?.message || 'تعذر تعيين الحساب الافتراضي');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.response?.data?.message || 'تعذر تعيين الحساب الافتراضي');
    } finally {
      setSettingDefaultId(null);
    }
  };

  const handleDelete = async (company: ShippingCompany, e: React.MouseEvent) => {
    e.stopPropagation();
    const isRemovableExtra =
      Boolean(company.providerKey && MULTI_ACCOUNT_PROVIDERS[company.providerKey]) &&
      company.accountRole === 'extra' &&
      !company.isDefaultAccount;
    if (isBuiltInShippingCompany(company) && !isRemovableExtra) {
      toast.error('شركات الشحن المدمجة لا يمكن حذفها');
      return;
    }
    if (confirm(`هل أنت متأكد من حذف شركة الشحن "${company.name}"؟`)) {
      try {
        const res: any = await apiClient.delete(`/shipping-companies/${company.id}`);
        if (res.data?.success) {
          toast.success('تم حذف شركة الشحن بنجاح');
          await fetchCompanies();
        } else {
          toast.error(res.data?.message || res.data?.error || 'فشل الحذف');
        }
      } catch (err: any) {
        toast.error(err?.response?.data?.message || err?.response?.data?.error || 'تعذر الحذف');
      }
    }
  };

  const displayedCompanies = useMemo(() => {
    const seenStandardKeys = new Set<string>();
    const result: ShippingCompany[] = [];

    const priorityWeight = (item: ShippingCompany) => {
      if (item.providerKey === 'QP_EXPRESS') return 1;
      if (item.providerKey === 'BOSTA') return 2;
      if (item.providerKey === 'TURBO') return 3;
      if (item.providerKey === 'HASHTAG') return 4;
      if (item.providerKey === 'LG_EXPRESS') return 5;
      if (item.providerKey === 'MEGA') return 6;
      return 10;
    };

    const sorted = [...companies].sort((a, b) => {
      const diff = priorityWeight(a) - priorityWeight(b);
      if (diff !== 0) return diff;
      if (
        a.providerKey &&
        a.providerKey === b.providerKey &&
        MULTI_ACCOUNT_PROVIDERS[a.providerKey] &&
        Boolean(a.isDefaultAccount) !== Boolean(b.isDefaultAccount)
      ) {
        return a.isDefaultAccount ? -1 : 1;
      }
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    for (const c of sorted) {
      if (c.providerKey && ['QP_EXPRESS', 'BOSTA', 'TURBO', 'HASHTAG', 'LG_EXPRESS', 'MEGA'].includes(c.providerKey)) {
        if (seenStandardKeys.has(c.providerKey)) continue;
        seenStandardKeys.add(c.providerKey);
      }
      result.push(c);
    }

    return result;
  }, [companies]);

  const accountsByProvider = useMemo(() => {
    const grouped: Record<string, ShippingCompany[]> = {};
    for (const key of Object.keys(MULTI_ACCOUNT_PROVIDERS)) {
      grouped[key] = companies
        .filter((c) => c.providerKey === key && Boolean(c.accountRole))
        .sort((a, b) => Number(Boolean(b.isDefaultAccount)) - Number(Boolean(a.isDefaultAccount)));
    }
    return grouped;
  }, [companies]);

  const copyWebhookUrl = (providerKey?: string, companyId?: string) => {
    const path = getCarrierWebhookPath(providerKey, companyId);
    if (!path) {
      toast.error('هذه الشركة تعمل بالسحب الدوري ولا تدعم الويب هوك');
      return;
    }
    const webhookUrl = `${envConfig.backendUrl}${path}`;
    navigator.clipboard.writeText(webhookUrl);
    toast.success('تم نسخ رابط الـ Webhook');
  };

  const stats = useMemo(() => {
    const total = displayedCompanies.length;
    const active = displayedCompanies.filter((c) => c.isActive).length;
    const live = displayedCompanies.filter((c) => c.integrationMode === 'LIVE').length;
    const manual = displayedCompanies.filter(
      (c) => c.integrationMode === 'MANUAL' || !c.integrationMode
    ).length;
    return { total, active, live, manual };
  }, [displayedCompanies]);

  return {
    companies,
    displayedCompanies,
    accountsByProvider,
    loading,
    viewMode,
    setViewMode,
    togglingId,
    settingDefaultId,
    testingConnection: formOps.testingConnection,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    modeFilter,
    setModeFilter,
    showModal: formOps.showModal,
    setShowModal: formOps.setShowModal,
    addingAccountFor: formOps.addingAccountFor,
    editingCompany: formOps.editingCompany,
    showAdvanced: formOps.showAdvanced,
    setShowAdvanced: formOps.setShowAdvanced,
    testedProfile: formOps.testedProfile,
    formData: formOps.formData,
    setFormData: formOps.setFormData,
    stats,
    fetchCompanies,
    handleToggleActive,
    handleSetDefaultAccount,
    handleTestConnection: formOps.handleTestConnection,
    handleOpenSettings: formOps.handleOpenSettings,
    handleOpenNewModal: formOps.handleOpenNewModal,
    handleOpenNewAccount: formOps.handleOpenNewAccount,
    handleSubmit: formOps.handleSubmit,
    handleTriggerChange: formOps.handleTriggerChange,
    handleDelete,
    copyWebhookUrl,
  };
};
