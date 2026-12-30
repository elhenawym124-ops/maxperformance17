import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { tToast } from '../../../utils/i18n-toast';
import { apiClient, type ApiRequestConfig } from '../../../services/apiClient';
import { broadcastService } from '../../../services/broadcastService';
import { customerService } from '../../../services/customerService';
import { socketService } from '../../../services/socketService';
import { cleanPhone, readSheetRows } from '../../../utils/contactSheet';
import type { SheetContact } from './dialogs/SheetRecipientsDialog';
import {
  BroadcastResult,
  Campaign,
  CustomerList,
  LeadCategory,
  MetaTemplate,
  Session,
} from './types';

interface UseWhatsAppTemplateBroadcastProps {
  companyId?: string;
  companyName?: string;
  superAdminMode?: boolean;
}

export function useWhatsAppTemplateBroadcastController({
  companyId,
}: UseWhatsAppTemplateBroadcastProps) {
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState('create');

  // Session & Template
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [templates, setTemplates] = useState<MetaTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [languageCode, setLanguageCode] = useState('en');

  // Header media for Meta templates with an IMAGE header
  const [waHeaderMedia, setWaHeaderMedia] = useState('');
  const [waHeaderMediaUrl, setWaHeaderMediaUrl] = useState('');
  const [headerMediaName, setHeaderMediaName] = useState('');
  const [headerUploading, setHeaderUploading] = useState(false);

  // Campaign creation
  const [campaignName, setCampaignName] = useState('');
  const [customerLists, setCustomerLists] = useState<CustomerList[]>([]);
  const [selectedListId, setSelectedListId] = useState('');
  const [leadCategories, setLeadCategories] = useState<LeadCategory[]>([]);
  const [selectedLeadCategoryId, setSelectedLeadCategoryId] = useState('');
  const [recipientsText, setRecipientsText] = useState('');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [recipientNames, setRecipientNames] = useState<Record<string, string>>({});
  const [sheetRows, setSheetRows] = useState<string[][] | null>(null);
  const [availableTags, setAvailableTags] = useState<{ name: string; count: number }[]>([]);
  const [selectedTag, setSelectedTag] = useState('');

  // Customer lists tab state
  const [listsSearch, setListsSearch] = useState('');
  const [listsFilter, setListsFilter] = useState<'all' | 'custom' | 'default'>('all');
  const [listToDelete, setListToDelete] = useState<CustomerList | null>(null);
  const [deletingList, setDeletingList] = useState(false);
  const [refreshingListId, setRefreshingListId] = useState<string | null>(null);

  const [scheduleAt, setScheduleAt] = useState('');
  const [templateVars] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<BroadcastResult | null>(null);
  const [sendProgress, setSendProgress] = useState<{ current: number; total: number; status: string } | null>(null);

  // Campaigns history
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);

  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null);
  const [expandedListId, setExpandedListId] = useState<string | null>(null);
  const [listMembers, setListMembers] = useState<Record<string, any[]>>({});
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [importingCategoryId, setImportingCategoryId] = useState<string | null>(null);

  const withCompanyConfig = useCallback(
    (config: ApiRequestConfig = {}) => (companyId ? { ...config, _companyId: companyId } : config),
    [companyId]
  );

  const fetchSessions = useCallback(async () => {
    try {
      const res = await apiClient.get('/whatsapp/sessions', withCompanyConfig());
      const metaSessions = ((res as any).data?.sessions || []).filter(
        (s: any) => s.provider === 'META_CLOUD' || s.metaWabaId
      );
      setSessions(metaSessions);
      if (metaSessions.length > 0 && !selectedSessionId) {
        const preferred = metaSessions.find((s: any) => s.outboundEnabled !== false) || metaSessions[0];
        setSelectedSessionId(preferred.id);
      }
    } catch {
      // Graceful fallback
    }
  }, [withCompanyConfig, selectedSessionId]);

  const fetchTemplates = useCallback(async () => {
    if (!selectedSessionId) {
      setTemplates([]);
      setSelectedTemplate('');
      return;
    }
    try {
      setTemplates([]);
      setSelectedTemplate('');
      const res = await apiClient.get(
        `/whatsapp-templates/templates?sessionId=${selectedSessionId}`,
        withCompanyConfig()
      );
      const approved = ((res as any).data?.templates || []).filter(
        (t: MetaTemplate) => t.status === 'APPROVED'
      );
      setTemplates(approved);
    } catch {
      setTemplates([]);
      setSelectedTemplate('');
    }
  }, [selectedSessionId, withCompanyConfig]);

  const fetchCustomerLists = useCallback(async () => {
    try {
      const res = await broadcastService.getCustomerLists();
      const lists = Array.isArray(res) ? res : (res as any)?.data || [];
      setCustomerLists(lists);
    } catch {
      // Graceful fallback
    }
  }, []);

  const filteredCustomerLists = useMemo(() => {
    let out = customerLists;
    if (listsFilter === 'custom') out = out.filter((l) => !l.isDefault);
    if (listsFilter === 'default') out = out.filter((l) => l.isDefault);
    if (listsSearch.trim()) {
      const q = listsSearch.trim().toLowerCase();
      out = out.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          (l.description || '').toLowerCase().includes(q)
      );
    }
    return out;
  }, [customerLists, listsFilter, listsSearch]);

  const reloadLists = useCallback(async () => {
    await fetchCustomerLists();
  }, [fetchCustomerLists]);

  const handleDeleteList = useCallback(async () => {
    if (!listToDelete) return;
    setDeletingList(true);
    try {
      await broadcastService.deleteCustomerList(listToDelete.id);
      toast.success('تم حذف القائمة');
      setListToDelete(null);
      await reloadLists();
    } catch (err: any) {
      toast.error(err?.message || 'فشل في حذف القائمة');
    } finally {
      setDeletingList(false);
    }
  }, [listToDelete, reloadLists]);

  const handleDuplicateList = useCallback(
    async (list: CustomerList) => {
      try {
        const criteria =
          typeof list.criteria === 'string'
            ? (() => {
                try {
                  return JSON.parse(list.criteria);
                } catch {
                  return {};
                }
              })()
            : list.criteria || {};
        await broadcastService.createCustomerList({
          name: `${list.name} (نسخة)`,
          description: list.description || '',
          criteria,
        });
        toast.success('تم إنشاء نسخة من القائمة');
        await reloadLists();
      } catch (err: any) {
        toast.error(err?.message || 'فشل في نسخ القائمة');
      }
    },
    [reloadLists]
  );

  const handleRefreshListCount = useCallback(
    async (list: CustomerList) => {
      if (list.isDefault) return;
      setRefreshingListId(list.id);
      try {
        await broadcastService.refreshCustomerListCount(list.id);
        toast.success('تم تحديث عدد العملاء');
        await reloadLists();
      } catch (err: any) {
        toast.error(err?.message || 'فشل في تحديث العدد');
      } finally {
        setRefreshingListId(null);
      }
    },
    [reloadLists]
  );

  const fetchLeadCategories = useCallback(async () => {
    try {
      const res = await apiClient.get('/whatsapp/lead-categories', withCompanyConfig());
      setLeadCategories((res as any).data?.data || []);
    } catch {
      // Graceful fallback
    }
  }, [withCompanyConfig]);

  const fetchDistinctTags = useCallback(async () => {
    try {
      const res = await customerService.getDistinctTags();
      setAvailableTags(res);
    } catch {
      // Graceful fallback
    }
  }, []);

  const fetchCampaigns = useCallback(async () => {
    try {
      setLoadingCampaigns(true);
      const res = await broadcastService.getCampaigns({ channel: 'whatsapp' }, { limit: 50 });
      const list = Array.isArray(res) ? res : res?.campaigns || [];
      setCampaigns(list.filter((c: Campaign) => c.channel === 'whatsapp' || !c.channel));
    } catch {
      // Graceful fallback
    } finally {
      setLoadingCampaigns(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
    fetchCustomerLists();
    fetchCampaigns();
    fetchLeadCategories();
    fetchDistinctTags();
  }, [fetchSessions, fetchCustomerLists, fetchCampaigns, fetchLeadCategories, fetchDistinctTags]);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const currentCampaignIdRef = useRef<string | null>(null);

  useEffect(() => {
    const handleProgress = (data: any) => {
      if (!data) return;
      if (currentCampaignIdRef.current && data.campaignId && data.campaignId !== currentCampaignIdRef.current) {
        return;
      }

      if (data.status === 'sending' || data.status === 'started') {
        setSendProgress({
          current: data.sent || 0,
          total: data.total || 0,
          status: 'sending'
        });
      } else if (data.status === 'completed') {
        setSendProgress({
          current: data.sent || 0,
          total: data.total || 0,
          status: 'completed'
        });
        setResult({
          sentCount: data.sent || 0,
          failedCount: data.failed || 0,
          sent: data.sent || 0,
          failed: data.failed || 0,
          success: true
        } as any);
        setSending(false);
        toast.success(`اكتمل إرسال الحملة: تم إرسال ${data.sent || 0} رسالة بنجاح`);
        fetchCampaigns();
      } else if (data.status === 'failed') {
        setSending(false);
        setSendProgress(null);
        setResult({
          sentCount: data.sent || 0,
          failedCount: data.failed || 0,
          errors: [{ error: data.error || 'فشل إرسال الحملة' }]
        } as any);
        toast.error(`فشل إرسال الحملة: ${data.error || 'خطأ غير معروف'}`);
        fetchCampaigns();
      }
    };

    socketService.onCampaignProgress(handleProgress);
    return () => {
      socketService.off('campaign:progress', handleProgress);
    };
  }, [fetchCampaigns]);

  // One spelling per number, so the same person is never counted twice.
  const mergeRecipients = useCallback((phones: string[]) => {
    setRecipients((prev) => [...new Set([...prev, ...phones.map((p) => cleanPhone(p) ?? p)])]);
  }, []);

  const addRecipients = useCallback(() => {
    // Cells copied from a sheet come with tabs: names and row numbers beside the phone are dropped.
    const parts = recipientsText.split(/[\n\t,;،؛]+/).filter((p) => /\p{Nd}/u.test(p));
    const wrong = parts.filter((p) => !cleanPhone(p) && p.replace(/\P{Nd}/gu, '').length >= 5);
    mergeRecipients(parts.filter((p) => cleanPhone(p)));
    setRecipientsText(wrong.join('\n'));
    if (wrong.length > 0) toast.warning(`${wrong.length} رقم غلط ماتضافش`);
  }, [recipientsText, mergeRecipients]);

  const openSheet = useCallback(async (file: File) => {
    try {
      const rows = await readSheetRows(file);
      if (rows.length === 0) toast.warning('الشيت فاضي');
      else setSheetRows(rows);
    } catch {
      toast.error('تعذر قراءة الملف');
    }
  }, []);

  const closeSheet = useCallback(() => setSheetRows(null), []);

  const addSheetContacts = useCallback(
    (contacts: SheetContact[]) => {
      mergeRecipients(contacts.map((c) => c.phone));
      setRecipientNames((prev) => ({
        ...prev,
        ...Object.fromEntries(contacts.filter((c) => c.name).map((c) => [c.phone, c.name])),
      }));
      setSheetRows(null);
    },
    [mergeRecipients]
  );

  const clearRecipients = useCallback(() => {
    setRecipients([]);
    setRecipientNames({});
    // Otherwise the same list, tag or category could not be chosen again.
    setSelectedListId('');
    setSelectedTag('');
    setSelectedLeadCategoryId('');
  }, []);

  const removeRecipient = useCallback((phone: string) => {
    setRecipients((prev) => prev.filter((p) => p !== phone));
  }, []);

  const fetchAllListPhones = useCallback(async (listId: string): Promise<string[]> => {
    const phones: string[] = [];
    const pageSize = 200;
    let page = 1;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const res = await broadcastService.getCustomersInListPaginated(listId, page, pageSize);
      const customers = (res as any)?.data || [];
      customers.forEach((c: any) => {
        if (c?.phone) phones.push(c.phone);
      });
      const total = (res as any)?.total ?? customers.length;
      if (!customers.length || page * pageSize >= total) break;
      page += 1;
    }
    return phones;
  }, []);

  const handleSelectList = useCallback(
    async (listId: string) => {
      setSelectedListId(listId);
      if (listId === 'manual') return;
      try {
        const phones = await fetchAllListPhones(listId);
        if (phones.length === 0) {
          toast.warning('لا يوجد أرقام هواتف في هذه القائمة');
          return;
        }
        mergeRecipients(phones);
        toast.success(`تم تحميل ${phones.length} عميل من القائمة`);
      } catch {
        tToast.error('WhatsAppTemplateBroadcast.failed_load_914a');
      }
    },
    [fetchAllListPhones, mergeRecipients]
  );

  const handleListSelectForSend = useCallback(
    async (list: CustomerList) => {
      setActiveTab('create');
      await handleSelectList(list.id);
      toast.success(`تم تحميل "${list.name}" (${list.count} عميل)`);
    },
    [handleSelectList]
  );

  useEffect(() => {
    const urlListId = searchParams.get('listId');
    if (!urlListId || urlListId === 'manual') return;
    let cancelled = false;
    const apply = async () => {
      const res = await broadcastService.getCustomerLists();
      const lists = Array.isArray(res) ? res : (res as any)?.data || [];
      const found = lists.find((l: any) => l.id === urlListId);
      if (cancelled) return;
      if (found) {
        setActiveTab('create');
        await handleSelectList(found.id);
        toast.success(`تم تحميل القائمة "${found.name}" (${found.count} عميل)`);
      } else {
        toast.error('القائمة المحددة غير موجودة');
      }
    };
    void apply();
    return () => {
      cancelled = true;
    };
  }, [searchParams, handleSelectList]);

  const handleSelectTag = useCallback(async (tagName: string) => {
    setSelectedTag(tagName);
    if (!tagName || tagName === 'none') return;
    try {
      const phones: string[] = [];
      for (let page = 1, more = true; more; page += 1) {
        const res = await customerService.getCustomers({ tag: tagName, page, limit: 1000 });
        const customers = res.data || [];
        phones.push(...customers.map((c: any) => c.phone).filter(Boolean));
        more = customers.length === 1000;
      }
      mergeRecipients(phones);
      toast.success(`تم تحميل ${phones.length} عميل يحمل الوسم: ${tagName}`);
    } catch {
      tToast.error('WhatsAppTemplateBroadcast.failed_load_914a');
    }
  }, [mergeRecipients]);

  const handleImportFromCategory = useCallback(
    async (categoryId: string, categoryName: string) => {
      setImportingCategoryId(categoryId);
      setSelectedLeadCategoryId(categoryId);
      try {
        const res = await apiClient.get(
          `/whatsapp/lead-categories/${categoryId}/contacts`,
          withCompanyConfig()
        );
        const contacts = (res as any).data?.data || [];
        // A group or a hidden number carries an internal WhatsApp id instead of a phone.
        const phones = contacts.map((c: any) => cleanPhone(c.phoneNumber)).filter(Boolean) as string[];
        if (phones.length === 0) {
          toast.warning(`لا يوجد أرقام هواتف في تصنيف "${categoryName}"`);
          return;
        }
        mergeRecipients(phones);
        const hidden = contacts.length - phones.length;
        toast.success(
          `تم تحميل ${phones.length} جهة اتصال من "${categoryName}"${hidden > 0 ? ` (${hidden} بدون رقم)` : ''}`
        );
        setActiveTab('create');
      } catch {
        tToast.error('WhatsAppTemplateBroadcast.msg_e35f');
      } finally {
        setImportingCategoryId(null);
      }
    },
    [withCompanyConfig, mergeRecipients]
  );

  const handleCreateCampaign = useCallback(async (extraData?: Record<string, any>) => {
    const isDynamic = extraData?.['audienceMode'] === 'dynamic';
    if (!campaignName || !selectedTemplate || (!isDynamic && recipients.length === 0)) {
      tToast.error('WhatsAppTemplateBroadcast.msg_03ea');
      return;
    }

    const currentTpl = templates.find((t) => t.name === selectedTemplate);
    const headerComp = currentTpl?.components?.find((c: any) => (c.type || '').toUpperCase() === 'HEADER');
    const headerRequiresMedia = headerComp && headerComp.format && headerComp.format !== 'TEXT';

    if (headerRequiresMedia && !waHeaderMedia) {
      toast.error(`القالب "${selectedTemplate}" يتطلب صورة أو وسيط (${headerComp.format}) في الترويسة (Header). يُرجى اختيار صورة أولاً`);
      return;
    }

    try {
      setSending(true);
      setResult(null);

      const isRecurring = extraData?.['recurrence'] && extraData['recurrence'] !== 'none';
      const sendNow = (scheduleAt || isRecurring) ? 'false' : 'true';

      const pickedSession = sessions.find((s) => s.id === selectedSessionId);
      if (pickedSession?.outboundEnabled === false) {
        toast.error('الإرسال موقوف على هذه القناة من إعدادات جلسات واتساب');
        return;
      }

      setSendProgress({ current: 0, total: recipients.length, status: 'sending' });

      const body: Record<string, any> = {
        name: campaignName,
        channel: 'whatsapp',
        message: `WhatsApp broadcast: ${selectedTemplate}${
          templateVars.length ? ` | vars: ${templateVars.join(',')}` : ''
        }`,
        targetAudience: selectedListId || 'manual',
        waTemplateName: selectedTemplate,
        waLanguageCode: languageCode,
        waHeaderMedia: waHeaderMedia || undefined,
        headerMediaUrl: waHeaderMediaUrl || undefined,
        whatsAppSessionId: selectedSessionId,
        manualPhones: JSON.stringify(recipients),
        manualNames: JSON.stringify(recipientNames),
        sendNow,
        scheduledAt: scheduleAt || undefined,
        ...(extraData || {}),
      };

      const campaignRes = await broadcastService.createCampaign(
        Object.entries(body).reduce((fd, [k, v]) => {
          if (v !== undefined && v !== null) fd.append(k, String(v));
          return fd;
        }, new FormData())
      );
      const campaignId = (campaignRes as any)?.data?.id || (campaignRes as any)?.id;
      currentCampaignIdRef.current = campaignId;

      setSendProgress({ current: 0, total: recipients.length, status: 'sending' });
      if (scheduleAt || isRecurring) {
        setResult({ scheduled: true, scheduledAt: scheduleAt || (campaignRes as any)?.data?.nextRunAt });
        tToast.success('WhatsAppTemplateBroadcast.msg_be37');
        setSending(false);
        setSendProgress(null);
        return;
      }

      const sendRes = await broadcastService.sendCampaign(campaignId, recipients);
      if (sendRes.success) {
        if ((sendRes as any).status === 'sending' || (sendRes as any).isAsync) {
          toast.success(sendRes.message || 'بدأ إرسال الحملة بنجاح في الخلفية');
          setResult({
            status: 'sending',
            sentCount: 0,
            failedCount: 0,
            total: recipients.length
          } as any);
          // keep sending = true so live progress bar tracks socket events
        } else if (sendRes.sentCount > 0) {
          toast.success(`تم إرسال ${sendRes.sentCount} رسالة بنجاح`);
          setResult(sendRes);
          setSending(false);
          setSendProgress(null);
        } else {
          setResult(sendRes);
          setSending(false);
          setSendProgress(null);
        }
        fetchCampaigns();
      } else {
        const errorMsg =
          (sendRes as any).failureReason ||
          (sendRes as any).details?.[0]?.error ||
          (sendRes as any).message ||
          'فشل إرسال الحملة';
        toast.error(`فشل إرسال الحملة: ${errorMsg}`);
        setResult(sendRes);
        setSending(false);
        setSendProgress(null);
      }
    } catch (err: any) {
      toast.error(err?.message || 'فشل');
      setResult({ sent: 0, failed: 0, errors: [{ error: err?.message }] });
      setSendProgress(null);
      setSending(false);
    } finally {
      if (scheduleAt) {
        setSending(false);
        setSendProgress(null);
      }
    }
  }, [
    campaignName,
    selectedTemplate,
    templates,
    languageCode,
    recipients,
    recipientNames,
    selectedListId,
    templateVars,
    scheduleAt,
    selectedSessionId,
    fetchCampaigns,
    waHeaderMedia,
  ]);

  const handleUploadHeaderMedia = useCallback(
    async (file: File) => {
      if (!selectedSessionId) {
        tToast.error('WhatsAppTemplateBroadcast.msg_03ea');
        return;
      }
      setHeaderUploading(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('sessionId', selectedSessionId);
        formData.append('purpose', 'broadcast');
        const res = await apiClient.post<{
          success?: boolean;
          mediaId?: string;
          url?: string;
          fileName?: string;
          error?: string;
        }>('/whatsapp-templates/templates/upload-media', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          ...withCompanyConfig(),
        });
        const data = res.data;
        if (data?.success && data.mediaId) {
          setWaHeaderMedia(data.mediaId);
          setWaHeaderMediaUrl(data.url || '');
          setHeaderMediaName(data.fileName || file.name);
          toast.success('تم رفع صورة الرأس - سترسل في هيدر القالب لكل عميل');
        } else {
          toast.error(data?.error || 'فشل رفع الصورة');
        }
      } catch (err: any) {
        toast.error(err?.response?.data?.error || 'فشل رفع الصورة إلى ميتا');
      } finally {
        setHeaderUploading(false);
      }
    },
    [selectedSessionId, withCompanyConfig]
  );

  const openRate = (c: Campaign) =>
    c.sentCount > 0 ? Math.round((c.openedCount / c.sentCount) * 100) : 0;
  const clickRate = (c: Campaign) =>
    c.sentCount > 0 ? Math.round((c.clickedCount / c.sentCount) * 100) : 0;
  const deliveryRate = (c: Campaign) =>
    c.recipientCount > 0 ? Math.round((c.deliveredCount / c.recipientCount) * 100) : 0;
  const replyRate = (c: Campaign) =>
    c.sentCount > 0 ? Math.round((((c as any).repliedCount || 0) / c.sentCount) * 100) : 0;

  const setWaHeaderMediaSafe = useCallback((v: string) => {
    setWaHeaderMedia(v);
    if (!v) setWaHeaderMediaUrl('');
  }, []);

  return {
    activeTab,
    setActiveTab,
    sessions,
    selectedSessionId,
    setSelectedSessionId,
    templates,
    selectedTemplate,
    setSelectedTemplate,
    languageCode,
    setLanguageCode,
    waHeaderMedia,
    setWaHeaderMedia: setWaHeaderMediaSafe,
    headerMediaName,
    setHeaderMediaName,
    headerUploading,
    campaignName,
    setCampaignName,
    customerLists,
    selectedListId,
    setSelectedListId,
    leadCategories,
    selectedLeadCategoryId,
    recipientsText,
    setRecipientsText,
    recipients,
    availableTags,
    selectedTag,
    listsSearch,
    setListsSearch,
    listsFilter,
    setListsFilter,
    listToDelete,
    setListToDelete,
    deletingList,
    refreshingListId,
    scheduleAt,
    setScheduleAt,
    sending,
    result,
    sendProgress,
    campaigns,
    loadingCampaigns,
    expandedCampaignId,
    setExpandedCampaignId,
    expandedListId,
    setExpandedListId,
    listMembers,
    setListMembers,
    loadingMembers,
    setLoadingMembers,
    importingCategoryId,
    filteredCustomerLists,
    addRecipients,
    removeRecipient,
    clearRecipients,
    sheetRows,
    openSheet,
    closeSheet,
    addSheetContacts,
    handleSelectList,
    handleListSelectForSend,
    handleSelectTag,
    handleImportFromCategory,
    handleCreateCampaign,
    handleUploadHeaderMedia,
    handleDeleteList,
    handleDuplicateList,
    handleRefreshListCount,
    openRate,
    clickRate,
    deliveryRate,
    replyRate,
    fetchCampaigns,
    withCompanyConfig,
  };
}
