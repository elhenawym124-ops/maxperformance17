import React, { useRef, useState } from "react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";

/**
 * منطق مصدر أرقام العميل (سحب من ميتا / استيراد CSV) في مكان واحد
 * عشان يبقى متاح من القائمة المختصرة للصف والكارت على حد سواء.
 */
export function useAgencyMetaSync(
  clientId: string,
  adAccountId: string | undefined,
  onSynced?: () => void | Promise<void>,
) {
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isLinked = Boolean(String(adAccountId || "").trim());

  const syncNow = async () => {
    if (!isLinked) {
      toast.error("العميل مش مربوط بحساب إعلاني. ضيف adAccountId من تعديل العميل الأول.");
      return;
    }
    try {
      setSyncing(true);
      const res = await apiClient.post<any>(
        `/agency/clients/${clientId}/sync-meta`,
        {},
        { _skipErrorToast: true } as any,
      );
      const summary = res.data?.data?.summary || {};
      if (Number(summary.synced) === 0) {
        toast.info(res.data?.message || "ميتا لم ترجع بيانات لهذه الفترة.");
      } else {
        toast.success(
          `تم سحب ${summary.synced} يوم من ميتا … إنفاق ${Number(summary.spend || 0).toLocaleString()} وأوردرات ${Number(summary.orders || 0).toLocaleString()}`,
        );
      }
      if (onSynced) await onSynced();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل سحب البيانات من ميتا");
    } finally {
      setSyncing(false);
    }
  };

  const importCsv = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setUploading(true);
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiClient.post<any>(`/agency/clients/${clientId}/import-csv`, formData, {
        _skipErrorToast: true,
      } as any);
      const rejected = Number(res.data?.data?.rejectedRows || 0);
      if (rejected > 0) {
        toast.warning(res.data?.message || `تم الاستيراد مع رفض ${rejected} صف`);
      } else {
        toast.success(res.data?.message || "تم استيراد ملف ميتا بنجاح");
      }
      if (onSynced) await onSynced();
    } catch (err: any) {
      const data = err.response?.data;
      const rejectedSamples = data?.data?.rejectedSamples || [];
      const firstReason = rejectedSamples[0]?.reason ? ` … ${rejectedSamples[0].reason}` : "";
      toast.error((data?.message || "فشل استيراد ملف CSV") + firstReason);
    } finally {
      setUploading(false);
    }
  };

  return { syncing, uploading, isLinked, syncNow, importCsv, fileInputRef };
}
