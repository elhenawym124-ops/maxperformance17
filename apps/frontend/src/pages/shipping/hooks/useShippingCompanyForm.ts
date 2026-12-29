import React, { useState } from 'react';
import { toast } from 'sonner';
import { apiClient } from '../../../services/apiClient';
import {
  type ShippingCompany,
  type ShippingCompanyFormData,
  type TestedProfile,
  parseSettings,
} from '../types';

export const INITIAL_SHIPPING_FORM_DATA: ShippingCompanyFormData = {
  name: '',
  slug: '',
  phone: '',
  email: '',
  website: '',
  apiKey: '',
  apiUrl: '',
  providerKey: 'MANUAL',
  integrationMode: 'MANUAL',
  linkedCompanyId: '',
  routingPriority: '',
  coverageGovernorates: '',
  maxCodAmount: '',
  dailyLimit: '',
  autoCreateShipments: false,
  aiAreaResolverEnabled: true,
  aiAreaResolverOnCreate: false,
  shipmentCreateTrigger: 'ON_ORDER',
  logoUrl: '',
  isActive: true,
  username: '',
  password: '',
  apiName: '',
  apiPassword: '',
  customerId: '',
  defaultNotes: '',
  pickupAddress: '',
  mainClientCode: '',
  senderNumber: '',
  companyId: '',
  webhookApiKeyName: '',
  webhookApiKeyValue: '',
  megaSenderName: '',
  megaSenderPhone: '',
  megaSenderAddress: '',
  megaSenderSector: '',
  megaSectorKeyword: '',
  megaServiceType: '1',
  megaAllowOpen: false,
  megaAllowPartial: false,
  megaPod: false,
  megaPaidOnline: false,
};

export const useShippingCompanyForm = (onSuccess: () => void) => {
  const [showModal, setShowModal] = useState(false);
  const [addingAccountFor, setAddingAccountFor] = useState<string | null>(null);
  const [editingCompany, setEditingCompany] = useState<ShippingCompany | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [testedProfile, setTestedProfile] = useState<TestedProfile | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [formData, setFormData] = useState<ShippingCompanyFormData>(INITIAL_SHIPPING_FORM_DATA);
  const openRequestRef = React.useRef(0);

  const handleSetShowModal = (show: boolean) => {
    setShowModal(show);
    if (!show) {
      setAddingAccountFor(null);
    }
  };

  const handleTestConnection = async (companyId?: string) => {
    const targetId = companyId || editingCompany?.id;
    if (!targetId) return;

    setTestingConnection(true);
    try {
      const payload = {
        username: formData.username,
        password: formData.password,
        apiName: formData.apiName,
        apiPassword: formData.apiPassword,
        apiKey: formData.apiKey,
        apiUrl: formData.apiUrl,
      };
      const res: any = await apiClient.post(`/shipping-companies/${targetId}/test-connection`, payload);
      if (res.data?.success) {
        toast.success(res.data.message || 'الاتصال ناجح ومكتمل');
        if (res.data.data) {
          setTestedProfile(res.data.data);
          if (res.data.data.customerId) {
            setFormData((prev) => ({
              ...prev,
              customerId: String(res.data.data.customerId),
              pickupAddress: prev.pickupAddress || res.data.data.address || '',
            }));
          }
        }
        onSuccess();
      } else {
        toast.error(res.data?.error || 'فشل الاتصال بشركة الشحن');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'تعذر فحص الاتصال');
    } finally {
      setTestingConnection(false);
    }
  };

  const handleOpenSettings = async (company: ShippingCompany, autoActivate = false) => {
    const requestId = ++openRequestRef.current;
    const settings = parseSettings(company.settings) as any;
    let aiAreaResolverEnabled = settings.aiAreaResolverEnabled !== false;
    let aiAreaResolverOnCreate = Boolean(settings.aiAreaResolverOnCreate);
    if (
      company.providerKey === 'TURBO' &&
      (typeof settings.aiAreaResolverEnabled !== 'boolean' || typeof settings.aiAreaResolverOnCreate !== 'boolean')
    ) {
      try {
        const res: any = await apiClient.get('/store-settings/turbo');
        const data = res?.data?.data || {};
        if (typeof settings.aiAreaResolverEnabled !== 'boolean' && typeof data.turboAiAreaResolverEnabled === 'boolean') {
          aiAreaResolverEnabled = data.turboAiAreaResolverEnabled;
        }
        if (typeof settings.aiAreaResolverOnCreate !== 'boolean' && typeof data.turboAiAreaResolverOnCreate === 'boolean') {
          aiAreaResolverOnCreate = data.turboAiAreaResolverOnCreate;
        }
      } catch {}
    }
    if (requestId !== openRequestRef.current) return;
    setEditingCompany(company);
    setAddingAccountFor(null);
    setShowAdvanced(false);
    setTestedProfile(null);
    const rawTrigger = String(settings.shipmentCreateTrigger || '').trim().toUpperCase();
    const validLoadedTrigger = ['ON_ORDER', 'ON_CONFIRM', 'ON_READY'].includes(rawTrigger)
      ? rawTrigger
      : 'ON_ORDER';

    setFormData({
      name: company.name,
      slug: company.slug || '',
      companyId: company.companyId || '',
      phone: company.phone || '',
      email: company.email || '',
      website: company.website || '',
      apiKey: '',
      apiUrl:
        company.apiUrl ||
        (company.providerKey === 'QP_EXPRESS'
          ? 'https://qpxpress.com:8001'
          : company.providerKey === 'BOSTA'
          ? 'https://app.bosta.co'
          : company.providerKey === 'HASHTAG'
          ? 'https://hashtag-express.com/app'
          : company.providerKey === 'MEGA'
          ? 'https://hazem-halan.com/api/shipment.php'
          : company.providerKey === 'LG_EXPRESS'
          ? 'https://a2x.lg.accuratess.com:8443/graphql'
          : ''),
      providerKey: company.providerKey || 'MANUAL',
      integrationMode: company.integrationMode || 'MANUAL',
      linkedCompanyId: company.linkedCompanyId || settings.linkedCompanyId || '',
      routingPriority:
        settings.routingPriority !== undefined && settings.routingPriority !== null
          ? String(settings.routingPriority)
          : '',
      coverageGovernorates: Array.isArray(settings.coverageGovernorates)
        ? settings.coverageGovernorates.join('، ')
        : settings.coverageGovernorates || '',
      maxCodAmount:
        settings.maxCodAmount !== undefined && settings.maxCodAmount !== null
          ? String(settings.maxCodAmount)
          : '',
      dailyLimit:
        settings.dailyLimit !== undefined && settings.dailyLimit !== null
          ? String(settings.dailyLimit)
          : '',
      autoCreateShipments: Boolean(settings.autoCreateShipments),
      aiAreaResolverEnabled,
      aiAreaResolverOnCreate,
      shipmentCreateTrigger: validLoadedTrigger,
      logoUrl: settings.logoUrl || '',
      isActive: autoActivate ? true : company.isActive,
      username: settings.username || settings.apiName || '',
      password: '',
      apiName: settings.apiName || settings.username || '',
      apiPassword: '',
      customerId: settings.customerId ? String(settings.customerId) : '',
      defaultNotes: settings.defaultNotes || '',
      pickupAddress: settings.pickupAddress || '',
      mainClientCode: settings.mainClientCode ? String(settings.mainClientCode) : '',
      senderNumber: settings.senderNumber || '',
      webhookApiKeyName: settings.webhookApiKeyName || '',
      webhookApiKeyValue: '',
      megaSenderName: settings.senderName || '',
      megaSenderPhone: settings.senderPhone || '',
      megaSenderAddress: settings.senderAddress || '',
      megaSenderSector: settings.senderSector || '',
      megaSectorKeyword: settings.sectorKeyword || '',
      megaServiceType: settings.serviceType ? String(settings.serviceType) : '1',
      megaAllowOpen: Boolean(settings.allowOpen),
      megaAllowPartial: Boolean(settings.allowPartial),
      megaPod: Boolean(settings.pod),
      megaPaidOnline: Boolean(settings.paidOnline),
      hasWebhookKey: Boolean(company.hasWebhookKey),
    });
    setShowModal(true);
  };

  const handleOpenNewModal = () => {
    openRequestRef.current += 1;
    setEditingCompany(null);
    setAddingAccountFor(null);
    setShowAdvanced(false);
    setTestedProfile(null);
    setFormData(INITIAL_SHIPPING_FORM_DATA);
    setShowModal(true);
  };

  const handleOpenNewAccount = (providerKey: string) => {
    openRequestRef.current += 1;
    setEditingCompany(null);
    setAddingAccountFor(providerKey);
    setShowAdvanced(false);
    setTestedProfile(null);
    setFormData({
      ...INITIAL_SHIPPING_FORM_DATA,
      providerKey,
      integrationMode: 'LIVE',
      isActive: true,
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (addingAccountFor && !editingCompany) {
        const trimmedName = formData.name.trim();
        const trimmedApiKey = formData.apiKey.trim();
        let payload: Record<string, unknown>;
        if (addingAccountFor === 'BOSTA') {
          const trimmedPickup = formData.pickupAddress.trim();
          payload = {
            name: trimmedName,
            providerKey: 'BOSTA',
            integrationMode: 'LIVE',
            apiKey: trimmedApiKey,
            ...(trimmedPickup ? { pickupAddress: trimmedPickup } : {}),
            settings: JSON.stringify({
              apiKey: trimmedApiKey,
              ...(trimmedPickup ? { pickupAddress: trimmedPickup } : {}),
            }),
          };
        } else {
          const trimmedClientCode = formData.mainClientCode.trim();
          const trimmedSender = formData.senderNumber.trim();
          payload = {
            name: trimmedName,
            providerKey: addingAccountFor,
            integrationMode: 'LIVE',
            apiKey: trimmedApiKey,
            mainClientCode: trimmedClientCode,
            senderNumber: trimmedSender || undefined,
            settings: JSON.stringify({
              mainClientCode: trimmedClientCode,
              senderNumber: trimmedSender || undefined,
              apiKey: trimmedApiKey,
            }),
          };
        }
        const res = await (apiClient as any).post('/shipping-companies', payload);
        if (res.data?.success) {
          toast.success(res.data?.message || 'تمت إضافة الحساب بنجاح');
          setShowModal(false);
          setAddingAccountFor(null);
          onSuccess();
        } else {
          toast.error(res.data?.error || res.data?.message || 'تعذر إضافة الحساب');
        }
        return;
      }

      const url = `/shipping-companies${editingCompany ? `/${editingCompany.id}` : ''}`;
      const method = editingCompany ? 'put' : 'post';

      const validTrigger = ['ON_ORDER', 'ON_CONFIRM', 'ON_READY'].includes(
        String(formData.shipmentCreateTrigger || '').trim().toUpperCase()
      )
        ? String(formData.shipmentCreateTrigger).trim().toUpperCase()
        : 'ON_ORDER';

      const settingsPayload = {
        autoCreateShipments: formData.autoCreateShipments,
        ...(formData.providerKey === 'TURBO'
          ? {
              aiAreaResolverEnabled: formData.aiAreaResolverEnabled !== false,
              aiAreaResolverOnCreate: Boolean(formData.aiAreaResolverOnCreate),
            }
          : {}),
        ...(formData.autoCreateShipments ? { shipmentCreateTrigger: validTrigger } : {}),
        logoUrl: formData.logoUrl || undefined,
        username: formData.username || formData.apiName || undefined,
        password: formData.password || formData.apiPassword || undefined,
        apiName: formData.apiName || formData.username || undefined,
        apiPassword: formData.apiPassword || formData.password || undefined,
        customerId: formData.customerId ? Number(formData.customerId) : undefined,
        defaultNotes: formData.defaultNotes || undefined,
        pickupAddress: formData.pickupAddress || undefined,
        mainClientCode: formData.mainClientCode || undefined,
        senderNumber: formData.senderNumber || undefined,
        apiKey: formData.apiKey || undefined,
        linkedCompanyId: formData.linkedCompanyId || undefined,
        ...(formData.providerKey === 'MEGA'
          ? {
              webhookApiKeyName: formData.webhookApiKeyName || undefined,
              webhookApiKeyValue: formData.webhookApiKeyValue || undefined,
              senderName: formData.megaSenderName || undefined,
              senderPhone: formData.megaSenderPhone || undefined,
              senderAddress: formData.megaSenderAddress || undefined,
              senderSector: formData.megaSenderSector || undefined,
              sectorKeyword: formData.megaSectorKeyword || undefined,
              serviceType: Number(formData.megaServiceType) || 1,
              allowOpen: Boolean(formData.megaAllowOpen),
              allowPartial: Boolean(formData.megaAllowPartial),
              pod: Boolean(formData.megaPod),
              paidOnline: Boolean(formData.megaPaidOnline),
            }
          : {}),
      };

      const resolvedIntegrationMode =
        formData.providerKey === 'MAXP_NETWORK'
          ? 'INTERNAL'
          : formData.providerKey === 'QP_EXPRESS' && (formData.username || formData.password)
          ? 'LIVE'
          : formData.providerKey === 'BOSTA' && (formData.apiKey || editingCompany?.hasApiCredentials)
          ? 'LIVE'
          : formData.providerKey === 'TURBO' && (formData.apiKey || editingCompany?.hasApiCredentials)
          ? 'LIVE'
          : formData.providerKey === 'HASHTAG' && (formData.apiName || formData.apiPassword || formData.username || formData.password || formData.apiKey)
          ? 'LIVE'
          : formData.providerKey === 'MEGA' && (
              formData.apiName ||
              formData.apiPassword ||
              formData.username ||
              formData.password ||
              formData.apiKey ||
              editingCompany?.hasApiCredentials
            )
          ? 'LIVE'
          : formData.providerKey === 'LG_EXPRESS' && (formData.username || formData.password || formData.apiKey)
          ? 'LIVE'
          : formData.integrationMode;

      const payload = {
        ...formData,
        shipmentCreateTrigger: formData.autoCreateShipments ? validTrigger : undefined,
        logoUrl: formData.logoUrl || undefined,
        integrationMode: resolvedIntegrationMode,
        settings: JSON.stringify(settingsPayload),
      };

      const res = await (apiClient as any)[method](url, payload);
      if (res.data?.success) {
        toast.success(
          editingCompany ? 'تم حفظ إعدادات الربط بنجاح' : 'تمت إضافة شركة الشحن بنجاح'
        );
        setShowModal(false);
        onSuccess();
      } else {
        toast.error(res.data?.message || res.data?.error || 'تعذر حفظ إعدادات الشركة');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.response?.data?.message || 'حدث خطأ أثناء الحفظ');
    }
  };

  return {
    showModal,
    setShowModal: handleSetShowModal,
    addingAccountFor,
    editingCompany,
    showAdvanced,
    setShowAdvanced,
    testedProfile,
    testingConnection,
    formData,
    setFormData,
    handleTestConnection,
    handleOpenSettings,
    handleTriggerChange: async (newTrigger: string) => {
      setFormData((prev) => ({ ...prev, shipmentCreateTrigger: newTrigger }));
      if (editingCompany) {
        try {
          const rawSettings = parseSettings(editingCompany.settings);
          const updatedSettings = {
            ...rawSettings,
            shipmentCreateTrigger: newTrigger,
          };
          await apiClient.put(`/shipping-companies/${editingCompany.id}`, {
            shipmentCreateTrigger: newTrigger,
            settings: JSON.stringify(updatedSettings),
          });
          toast.success('تم حفظ توقيت إنشاء البوليصة فوراً');
          onSuccess();
        } catch (err: any) {
          toast.error(err?.response?.data?.message || err?.response?.data?.error || 'تعذر الحفظ الفوري لتوقيت البوليصة');
        }
      }
    },
    handleOpenNewModal,
    handleOpenNewAccount,
    handleSubmit,
  };
};
