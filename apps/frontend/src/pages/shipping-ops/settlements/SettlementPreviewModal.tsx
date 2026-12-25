import React, { useState } from 'react';
import { X, Calculator, Check, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  SettlementMerchant,
  PreviewData,
  formatEgp,
} from './SettlementTypes';
import { CashWithCourierNotice } from './CashWithCourierNotice';

interface SettlementPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  merchants: SettlementMerchant[];
  onSettlementCreated: () => void;
  authHeaders: Record<string, string>;
}

export const SettlementPreviewModal: React.FC<SettlementPreviewModalProps> = ({
  isOpen,
  onClose,
  merchants,
  onSettlementCreated,
  authHeaders,
}) => {
  const [selectedMerchantId, setSelectedMerchantId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [selectedShipmentIds, setSelectedShipmentIds] = useState<string[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [issuing, setIssuing] = useState(false);

  if (!isOpen) return null;

  const handleGeneratePreview = async () => {
    if (!selectedMerchantId) {
      toast.error('يرجى اختيار عميل الشحن');
      return;
    }
    setLoadingPreview(true);
    try {
      const res = await fetch('/api/v1/shipping-portal/settlements/preview', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          merchantId: selectedMerchantId,
          from: from || undefined,
          to: to || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setPreview(data.data);
        setSelectedShipmentIds((data.data.lines || []).map((l: any) => l.shipmentId));
        if ((data.data.lines || []).length === 0) {
          toast.info('لا توجد شحنات مؤهلة للتسوية في هذه الفترة');
        }
      } else {
        toast.error(data.message || 'فشل في احتساب المعاينة');
      }
    } catch {
      toast.error('خطأ في الاتصال بالخادم');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleIssueSettlement = async () => {
    if (!preview || selectedShipmentIds.length === 0) {
      toast.error('يرجى تحديد شحنة واحدة على الأقل لإصدار الكشف');
      return;
    }
    setIssuing(true);
    try {
      const res = await fetch('/api/v1/shipping-portal/settlements', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          merchantId: selectedMerchantId,
          from: from || undefined,
          to: to || undefined,
          shipmentIds: selectedShipmentIds,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`تم إنشاء الكشف ${data.data.settlementNumber} بنجاح`);
        onSettlementCreated();
        onClose();
      } else {
        toast.error(data.message || 'فشل في إنشاء الكشف');
      }
    } catch {
      toast.error('خطأ في الاتصال بالخادم');
    } finally {
      setIssuing(false);
    }
  };

  const toggleSelectAll = () => {
    if (!preview) return;
    if (selectedShipmentIds.length === preview.lines.length) {
      setSelectedShipmentIds([]);
    } else {
      setSelectedShipmentIds(preview.lines.map((l) => l.shipmentId));
    }
  };

  const toggleShipment = (id: string) => {
    setSelectedShipmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const hasExtraFees = Boolean(
    preview?.lines?.some((l) => (l.extraFees || 0) > 0 || (l.shipment?.extraFees || 0) > 0) ||
    (preview?.summary?.extraFeesTotal != null && preview.summary.extraFeesTotal > 0)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-muted rounded-xl shadow-xl w-full max-w-[1200px] max-h-[90vh] flex flex-col border border-border dark:border-border">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border dark:border-border">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-primary" />
            <h3 className="font-bold text-foreground dark:text-white text-base">
              معاينة وتوليد كشف COD جديد
            </h3>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="p-4 bg-muted dark:bg-muted border-b border-border dark:border-border flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
              عميل الشحن *
            </label>
            <select
              value={selectedMerchantId}
              onChange={(e) => setSelectedMerchantId(e.target.value)}
              className="w-full text-sm border border-border dark:border-border rounded-lg px-3 py-2 bg-white dark:bg-muted text-foreground dark:text-white"
            >
              <option value="">-- اختر العميل --</option>
              {merchants.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
              التسليم من
            </label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="text-sm border border-border dark:border-border rounded-lg px-3 py-2 bg-white dark:bg-muted text-foreground dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
              إلى
            </label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="text-sm border border-border dark:border-border rounded-lg px-3 py-2 bg-white dark:bg-muted text-foreground dark:text-white"
            />
          </div>
          <button
            onClick={handleGeneratePreview}
            disabled={loadingPreview || !selectedMerchantId}
            className="px-4 py-2 bg-primary hover:bg-primary text-white text-sm font-medium rounded-lg disabled:opacity-50 transition-colors"
          >
            {loadingPreview ? 'جارٍ الاحتساب...' : 'احتساب المعاينة'}
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-auto p-4 space-y-4">
          {preview ? (
            <>
              <CashWithCourierNotice
                amount={preview.lines
                  .filter((l) => l.cashWithCourier && selectedShipmentIds.includes(l.shipmentId))
                  .reduce((sum, l) => sum + l.collectedAmount, 0)}
              />
              {/* Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-6 gap-2 text-center">
                <div className="bg-muted dark:bg-muted p-2.5 rounded-lg border border-border dark:border-border">
                  <span className="text-[11px] text-muted-foreground block">إجمالي المحصّل</span>
                  <span className="font-bold text-foreground dark:text-white text-sm tabular-nums">
                    {formatEgp(preview.summary.grossCOD)}
                  </span>
                </div>
                <div className="bg-muted dark:bg-muted p-2.5 rounded-lg border border-border dark:border-border">
                  <span className="text-[11px] text-muted-foreground block">رسوم الشحن</span>
                  <span className="font-bold text-destructive text-sm tabular-nums">
                    -{formatEgp(preview.summary.shippingFeesTotal)}
                  </span>
                </div>
                <div className="bg-muted dark:bg-muted p-2.5 rounded-lg border border-border dark:border-border">
                  <span className="text-[11px] text-muted-foreground block">رسوم COD</span>
                  <span className="font-bold text-destructive text-sm tabular-nums">
                    -{formatEgp(preview.summary.codFeesTotal)}
                  </span>
                </div>
                <div className="bg-muted dark:bg-muted p-2.5 rounded-lg border border-border dark:border-border">
                  <span className="text-[11px] text-muted-foreground block">رسوم المرتجع</span>
                  <span className="font-bold text-destructive text-sm tabular-nums">
                    -{formatEgp(preview.summary.returnFeesTotal)}
                  </span>
                </div>
                {(preview.summary.extraFeesTotal != null && preview.summary.extraFeesTotal > 0) && (
                  <div className="bg-muted dark:bg-muted p-2.5 rounded-lg border border-border dark:border-border">
                    <span className="text-[11px] text-muted-foreground block">رسوم إضافية</span>
                    <span className="font-bold text-destructive text-sm tabular-nums">
                      -{formatEgp(preview.summary.extraFeesTotal)}
                    </span>
                  </div>
                )}
                <div className="col-span-2 sm:col-span-1 bg-success/10 dark:bg-success/15 p-2.5 rounded-lg border border-success dark:border-success">
                  <span className="text-[11px] text-success dark:text-success font-medium block">
                    صافي التوريد
                  </span>
                  <span className="font-bold text-success dark:text-success text-base tabular-nums">
                    {formatEgp(preview.summary.netPayout)}
                  </span>
                </div>
              </div>

              {/* Lines Table */}
              <div className="border border-border dark:border-border rounded-lg overflow-hidden">
                <div className="bg-muted dark:bg-muted px-3 py-2 flex items-center justify-between text-xs text-foreground dark:text-muted-foreground">
                  <label className="flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={
                        selectedShipmentIds.length === preview.lines.length && preview.lines.length > 0
                      }
                      onChange={toggleSelectAll}
                      className="rounded text-primary"
                    />
                    تحديد الكل ({selectedShipmentIds.length} من {preview.lines.length})
                  </label>
                  <span>
                    مسلّمة: {preview.summary.deliveredCount} · مرتجعة: {preview.summary.returnedCount}
                  </span>
                </div>
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-muted dark:bg-muted sticky top-0 text-muted-foreground border-b border-border dark:border-border">
                      <tr>
                        <th className="p-2 w-8"></th>
                        <th className="p-2">الباركود / التتبع</th>
                        <th className="p-2">المستلم / المحافظة</th>
                        <th className="p-2">الحالة</th>
                        <th className="p-2 text-left">المحصّل</th>
                        <th className="p-2 text-left">رسوم الشحن</th>
                        <th className="p-2 text-left">رسوم COD</th>
                        <th className="p-2 text-left">رسوم المرتجع</th>
                        {hasExtraFees && <th className="p-2 text-left">رسوم إضافية</th>}
                        <th className="p-2 text-left font-bold">الصافي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border dark:divide-border">
                      {preview.lines.map((l) => {
                        const lineExtra = l.extraFees ?? l.shipment?.extraFees ?? 0;
                        return (
                          <tr
                            key={l.shipmentId}
                            onClick={() => toggleShipment(l.shipmentId)}
                            className={`hover:bg-muted/30 dark:hover:bg-muted cursor-pointer ${
                              selectedShipmentIds.includes(l.shipmentId) ? 'bg-primary/10 dark:bg-primary/20' : ''
                            }`}
                          >
                            <td className="p-2 text-center" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={selectedShipmentIds.includes(l.shipmentId)}
                                onChange={() => toggleShipment(l.shipmentId)}
                                className="rounded text-primary"
                              />
                            </td>
                            <td className="p-2 font-mono text-[11px]">{l.shipmentBarcode}</td>
                            <td className="p-2">
                              <div>{l.recipientName}</div>
                              <div className="text-[10px] text-muted-foreground">{l.destinationGovernorate}</div>
                            </td>
                            <td className="p-2">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                  l.status === 'DELIVERED'
                                    ? 'bg-success/10 text-success'
                                    : 'bg-destructive/10 text-destructive'
                                }`}
                              >
                                {l.status === 'DELIVERED' ? 'مسلمة' : 'مرتجع'}
                              </span>
                              {l.cashWithCourier && (
                                <div className="mt-0.5 text-[10px] text-warning">مع المندوب</div>
                              )}
                            </td>
                            <td className="p-2 text-left tabular-nums">{formatEgp(l.collectedAmount)}</td>
                            <td className="p-2 text-left tabular-nums text-destructive">
                              {l.shippingFee > 0 ? `-${formatEgp(l.shippingFee)}` : '0.00'}
                            </td>
                            <td className="p-2 text-left tabular-nums text-destructive">
                              {l.codFee > 0 ? `-${formatEgp(l.codFee)}` : '0.00'}
                            </td>
                            <td className="p-2 text-left tabular-nums text-destructive">
                              {l.returnFee > 0 ? `-${formatEgp(l.returnFee)}` : '0.00'}
                            </td>
                            {hasExtraFees && (
                              <td className="p-2 text-left tabular-nums text-destructive">
                                {lineExtra > 0 ? `-${formatEgp(lineExtra)}` : '0.00'}
                              </td>
                            )}
                            <td className="p-2 text-left tabular-nums font-bold text-foreground dark:text-white">
                              {formatEgp(l.net)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-12 text-muted-foreground flex flex-col items-center gap-2">
              <AlertCircle className="w-8 h-8 text-muted-foreground" />
              <p className="text-sm">اختر عميل الشحن والفترة الزمنية ثم اضغط "احتساب المعاينة"</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-muted dark:bg-muted border-t border-border dark:border-border flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-border dark:border-border rounded-lg text-sm text-foreground dark:text-muted-foreground hover:bg-muted"
          >
            إغلاق
          </button>
          <button
            onClick={handleIssueSettlement}
            disabled={issuing || !preview || selectedShipmentIds.length === 0}
            className="px-4 py-2 bg-success hover:bg-success text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-1.5 transition-colors"
          >
            <Check className="w-4 h-4" />
            {issuing ? 'جارٍ إصدار الكشف...' : `إصدار الكشف (${selectedShipmentIds.length} شحنة)`}
          </button>
        </div>
      </div>
    </div>
  );
};
