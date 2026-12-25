import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../hooks/useAuthSimple';
import {
  ArrowRight,
  Copy,
  Clock,
  User,
  MapPin,
  Package,
  Banknote,
  Building2,
  XCircle,
  RefreshCw,
  CheckCircle2,
  Calendar,
  AlertTriangle,
  Printer,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { shippingOpsService, ShipmentItem } from '../../services/shippingOpsService';
import { getStatusBadge, formatDate, formatCurrency, printShipmentLabel } from './shippingOpsShared';
import { ShipmentTransitionsBar } from './ShipmentTransitionsBar';

/** The photo a courier attached to a report, kept in the event's JSON metadata */
const proofPhotoOf = (metadata?: string | null): string | null => {
  try {
    return JSON.parse(metadata || '{}').photoUrl || null;
  } catch {
    return null;
  }
};

export const ShippingParcelDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const { user } = useAuth();
  const isFinancialAuthorized = ['OWNER', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'ADMIN', 'OPERATIONS'].includes(user?.role || '');

  const [shipment, setShipment] = useState<ShipmentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Cancel dialog state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelLoading, setCancelLoading] = useState(false);
  const [printCopies, setPrintCopies] = useState<number>(1);

  // Reattempt modal state (SHIP-W3)
  const [showReattemptModal, setShowReattemptModal] = useState(false);
  const [reattemptDate, setReattemptDate] = useState('');
  const [reattemptNotes, setReattemptNotes] = useState('');
  const [reattemptLoading, setReattemptLoading] = useState(false);

  const handleReattempt = async () => {
    if (!shipment) return;
    try {
      setReattemptLoading(true);
      const updated = await shippingOpsService.reattemptShipment(shipment.id, {
        nextAttemptDate: reattemptDate ? new Date(reattemptDate).toISOString() : undefined,
        notes: reattemptNotes.trim() || undefined,
      });
      toast.success(isEn ? 'Reattempt scheduled successfully' : 'تمت إعادة جدولة الشحنة بنجاح');
      setShipment(updated);
      setShowReattemptModal(false);
      setReattemptDate('');
      setReattemptNotes('');
      loadShipment();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'تعذر إعادة جدولة الشحنة';
      toast.error(msg);
    } finally {
      setReattemptLoading(false);
    }
  };

  const loadShipment = useCallback(async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const data = await shippingOpsService.getShipmentById(id);
      setShipment(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('shippingOps.loadError', 'حدث خطأ أثناء تحميل بيانات الشحنة');
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    loadShipment();
  }, [loadShipment]);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(isEn ? 'Copied to clipboard' : 'تم النسخ للحافظة');
  };

  const handleCancel = async () => {
    if (!shipment) return;
    try {
      setCancelLoading(true);
      const updated = await shippingOpsService.cancelShipment(shipment.id, cancelReason);
      toast.success(isEn ? 'Shipment cancelled successfully' : 'تم إلغاء الشحنة بنجاح');
      setShipment(updated);
      setShowCancelModal(false);
      setCancelReason('');
      loadShipment();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'تعذر إلغاء الشحنة';
      toast.error(msg);
    } finally {
      setCancelLoading(false);
    }
  };

  if (loading && !shipment) {
    return (
      <div className="p-12 text-center text-muted-foreground">
        <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-muted-foreground" />
        <span>{isEn ? 'Loading shipment details...' : 'جاري تحميل تفاصيل الشحنة...'}</span>
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="p-6 w-full max-w-[1800px] mx-auto space-y-4">
        <div className="p-4 bg-destructive/10 dark:bg-destructive/15 border border-destructive dark:border-destructive text-destructive dark:text-destructive rounded-xl text-sm">
          {error || 'الشحنة غير موجودة'}
        </div>
        <Link
          to="/shipping-ops/parcels"
          className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
        >
          <ArrowRight className="w-4 h-4 rtl:rotate-180" />
          <span>{isEn ? 'Back to Parcels' : 'العودة لسجل الشحنات'}</span>
        </Link>
      </div>
    );
  }

  const badge = getStatusBadge(shipment.status, isEn);
  const isPending = shipment.status === 'PENDING';

  return (
    <div className="p-4 sm:p-6 space-y-6 w-full max-w-[1800px] mx-auto text-foreground dark:text-muted-foreground">
      {/* Header (No nav element) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border dark:border-border pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <Link to="/shipping-ops/parcels" className="hover:underline">
              {t('shippingOps.parcels', 'الشحنات والطرود')}
            </Link>
            <span>/</span>
            <span className="font-mono">{shipment.trackingNumber}</span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight font-mono">
              {shipment.trackingNumber}
            </h1>
            <button
              onClick={() => handleCopy(shipment.trackingNumber)}
              className="p-1.5 text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground transition"
              title="نسخ رقم التتبع"
            >
              <Copy className="w-4 h-4" />
            </button>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.badgeClass}`}>
              {badge.label}
            </span>
            {shipment.remittedAt && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-success/10 text-success border border-success dark:bg-success/15 dark:text-success dark:border-success">
                {isEn ? `Remitted: ${formatDate(shipment.remittedAt)}` : `تم التوريد: ${formatDate(shipment.remittedAt)}`}
              </span>
            )}
            {shipment.parentShipmentId && (
              <Link
                to={`/shipping-ops/parcels/${shipment.parentShipmentId}`}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary hover:underline dark:bg-primary/15 dark:text-primary dark:border-primary"
              >
                <span>{isEn ? 'Reshipped from previous' : 'معاد إرسالها من الشحنة السابقة'}</span>
              </Link>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/shipping-ops/parcels"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium border border-border dark:border-border rounded-lg hover:bg-muted dark:hover:bg-muted transition"
          >
            <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            <span>{isEn ? 'Back to List' : 'سجل الشحنات'}</span>
          </Link>

          {/* Print Toolbar: Waybill, Invoice, Both + Copies (SHIP-W17) */}
          <div className="flex items-center gap-1 bg-muted dark:bg-muted p-1 rounded-xl border border-border dark:border-border">
            <div className="flex items-center gap-1 px-1.5">
              <span className="text-[11px] text-muted-foreground font-medium">{isEn ? 'Copies:' : 'النسخ:'}</span>
              <select
                value={printCopies}
                onChange={(e) => setPrintCopies(Number(e.target.value))}
                className="text-xs bg-white dark:bg-muted border border-border dark:border-border rounded-md px-1.5 py-1 text-foreground dark:text-muted-foreground font-bold focus:ring-1 focus:ring-primary"
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
              </select>
            </div>
            <button
              onClick={() => printShipmentLabel(shipment.id, shipment.trackingNumber, 'WAYBILL', printCopies)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-primary hover:bg-primary text-white rounded-lg transition active:scale-95 shadow-sm cursor-pointer"
              title={isEn ? 'Print Waybill (A6)' : 'طباعة بوليصة شحن لصق'}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isEn ? 'Waybill' : 'بوليصة'}</span>
            </button>
            <button
              onClick={() => printShipmentLabel(shipment.id, shipment.trackingNumber, 'INVOICE', printCopies)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-success hover:bg-success text-white rounded-lg transition active:scale-95 shadow-sm cursor-pointer"
              title={isEn ? 'Print COD Invoice' : 'طباعة فاتورة تحصيل COD'}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isEn ? 'Invoice' : 'فاتورة'}</span>
            </button>
            <button
              onClick={() => printShipmentLabel(shipment.id, shipment.trackingNumber, 'BOTH', printCopies)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-white rounded-lg transition active:scale-95 shadow-sm cursor-pointer"
              title={isEn ? 'Print Both (Waybill + Invoice)' : 'طباعة الاثنين (بوليصة + فاتورة)'}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isEn ? 'Both' : 'الاثنين'}</span>
            </button>
          </div>

          {/* Dynamic Allowed Transition Actions */}
          <ShipmentTransitionsBar shipment={shipment} onUpdated={loadShipment} />
        </div>
      </div>

      {/* Grid: 4 Core Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {/* Recipient Card */}
        <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold border-b border-border dark:border-border pb-2">
            <User className="w-4 h-4 text-primary dark:text-primary" />
            <span>{t('shippingOps.details.recipientDetails', 'بيانات المستلم والوجهة')}</span>
          </div>
          <div className="space-y-2 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">الاسم:</span>
              <span className="font-medium">{shipment.recipientName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">الهاتف الأساسي:</span>
              <span className="font-mono font-medium" dir="ltr">{shipment.recipientPhone}</span>
            </div>
            {shipment.recipientPhone2 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">هاتف بديل:</span>
                <span className="font-mono" dir="ltr">{shipment.recipientPhone2}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">المحافظة:</span>
              <span className="font-medium">{shipment.destinationGovernorate}</span>
            </div>
            {shipment.destinationCity && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">المدينة / المنطقة:</span>
                <span>{shipment.destinationCity}</span>
              </div>
            )}
            <div className="pt-2 border-t border-border dark:border-border">
              <span className="text-muted-foreground block mb-1">العنوان التفصيلي:</span>
              <p className="text-foreground dark:text-muted-foreground font-medium">{shipment.destinationAddress}</p>
            </div>
          </div>
        </div>

        {/* Cargo & Content Card */}
        <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold border-b border-border dark:border-border pb-2">
            <Package className="w-4 h-4 text-primary dark:text-primary" />
            <span>{t('shippingOps.details.parcelInfo', 'مواصفات الطرد والبضاعة')}</span>
          </div>
          <div className="space-y-2 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">عدد القطع:</span>
              <span className="font-medium tabular-nums">{shipment.pieces || 1} قطعة</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">الوزن:</span>
              <span className="font-medium tabular-nums">{shipment.weight} كجم</span>
            </div>
            {shipment.contentDescription && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">وصف المحتوى:</span>
                <span className="font-medium">{shipment.contentDescription}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">قابل للكسر:</span>
              <span className={shipment.isFragile ? 'text-warning font-semibold' : 'text-muted-foreground'}>
                {shipment.isFragile ? 'نعم (عناية خاصة)' : 'لا'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">معاينة الطرد:</span>
              <span className={shipment.allowOpenPackage ? 'text-success font-semibold' : 'text-muted-foreground'}>
                {shipment.allowOpenPackage ? 'مسموح بالفتح' : 'غير مسموح'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">العميل / التاجر:</span>
              <span className="font-medium">{shipment.merchant?.name || 'مباشر (بدون تاجر)'}</span>
            </div>
          </div>
        </div>

        {/* Financials Card */}
        <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold border-b border-border dark:border-border pb-2">
            <Banknote className="w-4 h-4 text-success" />
            <span>{t('shippingOps.details.financials', 'الشؤون المالية والتحصيل')}</span>
          </div>
          <div className="space-y-2 text-xs sm:text-sm">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">مبلغ التحصيل المطلوب (COD):</span>
              <span className="text-base font-bold tabular-nums text-foreground dark:text-muted-foreground">
                {formatCurrency(shipment.codAmount, shipment.currency)}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">المبلغ المحصّل فعلياً:</span>
              <span className="font-semibold tabular-nums text-success">
                {shipment.collectedAmount !== null && shipment.collectedAmount !== undefined
                  ? formatCurrency(shipment.collectedAmount, shipment.currency)
                  : 'لم يُحصّل بعد'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">تكلفة الشحن المحتسبة:</span>
              <span className="font-medium tabular-nums text-primary dark:text-primary">
                {formatCurrency(shipment.cost, shipment.currency)}
              </span>
            </div>
            {isFinancialAuthorized && shipment.marginAmount !== null && shipment.marginAmount !== undefined && (
              <div className="mt-3 pt-3 border-t border-border dark:border-border space-y-2 bg-muted dark:bg-muted p-3 rounded-lg border border-border dark:border-border">
                <div className="flex items-center justify-between text-xs font-semibold text-foreground dark:text-muted-foreground">
                  <span className="flex items-center gap-1.5 text-success dark:text-success">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>الهامش والربحية</span>
                  </span>
                  {shipment.costSource && (
                    <span className="text-[10px] font-normal px-2 py-0.5 rounded bg-white dark:bg-muted text-muted-foreground border border-border dark:border-border">
                      {shipment.costSource === 'COMMISSION_RULE' ? 'لائحة عمولات' : shipment.costSource === 'FALLBACK_GOV_AVG' ? 'متوسط المحافظة' : shipment.costSource}
                    </span>
                  )}
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">تكلفة المندوب:</span>
                  <span className="font-medium tabular-nums text-foreground dark:text-muted-foreground">
                    {formatCurrency(shipment.courierCost ?? 0, shipment.currency)}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">صافي الهامش:</span>
                  <span className={`font-bold tabular-nums ${(shipment.marginAmount ?? 0) >= 0 ? 'text-success dark:text-success' : 'text-destructive dark:text-destructive'}`}>
                    {formatCurrency(shipment.marginAmount ?? 0, shipment.currency)}
                  </span>
                </div>
                {shipment.cost > 0 && (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">نسبة الهامش:</span>
                    <span className={`font-semibold tabular-nums ${(shipment.marginAmount ?? 0) >= 0 ? 'text-success dark:text-success' : 'text-destructive dark:text-destructive'}`}>
                      {Math.round(((shipment.marginAmount ?? 0) / shipment.cost) * 1000) / 10}%
                    </span>
                  </div>
                )}
              </div>
            )}
            {shipment.declaredValue && (
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">القيمة المعلنة للبضاعة:</span>
                <span className="tabular-nums">{formatCurrency(shipment.declaredValue, shipment.currency)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Metadata & Courier Info */}
        <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold border-b border-border dark:border-border pb-2">
            <Clock className="w-4 h-4 text-primary dark:text-primary" />
            <span>معلومات التشغيل والتاريخ</span>
          </div>
          <div className="space-y-2 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">تاريخ الإنشاء:</span>
              <span className="font-medium">{formatDate(shipment.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">نوع الناقل:</span>
              <span>{shipment.carrierType === 'MANUAL' ? 'أسطول داخلي / يدوي' : shipment.carrierType}</span>
            </div>
            {shipment.courier && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">المندوب المكلّف:</span>
                <span className="font-medium">{shipment.courier.name} ({shipment.courier.phone})</span>
              </div>
            )}
            {shipment.shippingCompany && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">شركة الشحن:</span>
                <span className="font-medium">{shipment.shippingCompany.name}</span>
              </div>
            )}
          </div>
        </div>

        {/* Failure Reasons & Delivery Attempts Card (SHIP-W3) */}
        {(Boolean(shipment.failureReasonCode) || Boolean(shipment.attemptCount && shipment.attemptCount > 0) || shipment.status === 'FAILED') && (
          <div className="bg-warning/10 dark:bg-warning/20 border border-warning dark:border-warning/80 rounded-xl p-4 sm:p-5 space-y-3 md:col-span-2">
            <div className="flex items-center justify-between border-b border-warning dark:border-warning/60 pb-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-warning dark:text-warning">
                <AlertTriangle className="w-4 h-4 text-warning" />
                <span>سجل محاولات التوصيل وأسباب الفشل</span>
              </div>
              <button
                onClick={() => setShowReattemptModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold bg-warning hover:bg-warning text-white rounded-lg transition active:scale-95 shadow-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>إعادة جدولة</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
              <div className="p-3 bg-white dark:bg-muted rounded-lg border border-warning dark:border-warning/40">
                <span className="text-muted-foreground block text-[11px] mb-0.5">عدد المحاولات</span>
                <span className="text-base font-bold text-warning dark:text-warning tabular-nums">
                  {shipment.attemptCount || 0} محاولة
                </span>
              </div>
              <div className="p-3 bg-white dark:bg-muted rounded-lg border border-warning dark:border-warning/40">
                <span className="text-muted-foreground block text-[11px] mb-0.5">سبب الفشل</span>
                <span className="font-semibold text-foreground dark:text-muted-foreground">
                  {shipment.failureReasonLabelAr || shipment.failureReasonCode || 'غير محدد'}
                </span>
              </div>
              <div className="p-3 bg-white dark:bg-muted rounded-lg border border-warning dark:border-warning/40">
                <span className="text-muted-foreground block text-[11px] mb-0.5">موعد المحاولة القادمة</span>
                <span className="font-semibold text-primary dark:text-primary">
                  {shipment.nextAttemptDate ? formatDate(shipment.nextAttemptDate) : 'لم يُحدد موعد بعد'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Shipment Event Timeline */}
      <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 text-base font-bold border-b border-border dark:border-border pb-3">
          <Clock className="w-5 h-5 text-primary dark:text-primary" />
          <span>{t('shippingOps.details.timelineTitle', 'سجل مسار وأحداث الشحنة (Timeline)')}</span>
        </div>

        {!shipment.events || shipment.events.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            {t('shippingOps.details.noEvents', 'لا توجد أحداث مسجلة بعد')}
          </div>
        ) : (
          <div className="relative border-r-2 border-border dark:border-border me-3 pe-6 space-y-6">
            {shipment.events.map((evt) => {
              const toBadge = getStatusBadge(evt.toStatus, isEn);
              const photoUrl = proofPhotoOf(evt.metadata);
              return (
                <div key={evt.id} className="relative">
                  {/* Circle dot on timeline */}
                  <span className="absolute -right-[31px] top-1 w-3.5 h-3.5 rounded-full bg-primary ring-4 ring-white dark:ring-border" />

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-semibold text-foreground dark:text-muted-foreground">
                        {evt.reasonCode || 'تحديث الحالة'}
                      </span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${toBadge.badgeClass}`}>
                        {toBadge.label}
                      </span>
                      <span className="text-muted-foreground font-mono">
                        {formatDate(evt.createdAt)}
                      </span>
                    </div>

                    {evt.notes && (
                      <p className="text-xs text-foreground dark:text-muted-foreground">
                        {evt.notes}
                      </p>
                    )}

                    {photoUrl && (
                      <a href={photoUrl} target="_blank" rel="noreferrer" className="inline-block">
                        <img
                          src={photoUrl}
                          alt="صورة الإثبات"
                          loading="lazy"
                          className="h-24 w-24 rounded-lg border border-border object-cover"
                        />
                      </a>
                    )}

                    <div className="text-[11px] text-muted-foreground">
                      بواسطة: <span className="font-medium text-foreground dark:text-muted-foreground">{evt.actorName || evt.actorType}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cancel Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl p-5 max-w-md w-full space-y-4 shadow-xl">
            <div className="flex items-center gap-3 text-destructive">
              <XCircle className="w-6 h-6 shrink-0" />
              <h3 className="font-bold text-base text-foreground dark:text-muted-foreground">
                {t('shippingOps.list.cancelConfirmTitle', 'تأكيد إلغاء الشحنة')}
              </h3>
            </div>
            <p className="text-xs text-foreground dark:text-muted-foreground">
              {t('shippingOps.list.cancelConfirmDesc', 'هل أنت متأكد من رغبتك في إلغاء هذه الشحنة؟')}
            </p>
            <div>
              <label htmlFor="cancelReason" className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                سبب الإلغاء
              </label>
              <input
                id="cancelReason"
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="طلب العميل، خطأ في العنوان..."
                className="w-full px-3 py-2 text-xs bg-muted dark:bg-muted border border-border dark:border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-destructive"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border dark:border-border">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                disabled={cancelLoading}
                className="px-3.5 py-2 text-xs font-medium border border-border dark:border-border rounded-lg hover:bg-muted dark:hover:bg-muted transition"
              >
                {t('shippingOps.list.cancelDismissBtn', 'تراجع')}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelLoading}
                className="px-4 py-2 text-xs font-semibold text-white bg-destructive hover:bg-destructive rounded-lg transition active:scale-95 disabled:opacity-50"
              >
                {cancelLoading ? 'جاري الإلغاء...' : t('shippingOps.list.confirmCancelBtn', 'تأكيد الإلغاء')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reattempt Modal (SHIP-W3) */}
      {showReattemptModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-muted border border-border dark:border-border rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-base font-bold text-warning dark:text-warning border-b border-border dark:border-border pb-3">
              <RotateCcw className="w-5 h-5 text-warning" />
              <span>إعادة جدولة محاولة التوصيل</span>
            </div>

            <p className="text-xs text-muted-foreground dark:text-muted-foreground">
              سيتم زيادة عدد المحاولات للشحنة وجدولتها للتوصيل في التاريخ المحدد
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                  تاريخ ووقت المحاولة القادمة
                </label>
                <input
                  type="datetime-local"
                  value={reattemptDate}
                  onChange={(e) => setReattemptDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-muted dark:bg-muted border border-border dark:border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-warning"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                  ملاحظات إعادة الجدولة
                </label>
                <textarea
                  value={reattemptNotes}
                  onChange={(e) => setReattemptNotes(e.target.value)}
                  placeholder="ملاحظات المنسق أو اتفاق الموعد مع العميل..."
                  rows={3}
                  className="w-full px-3 py-2 text-xs bg-muted dark:bg-muted border border-border dark:border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-warning resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border dark:border-border">
              <button
                type="button"
                onClick={() => setShowReattemptModal(false)}
                disabled={reattemptLoading}
                className="px-3.5 py-2 text-xs font-medium border border-border dark:border-border rounded-lg hover:bg-muted dark:hover:bg-muted transition cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                onClick={handleReattempt}
                disabled={reattemptLoading}
                className="px-4 py-2 text-xs font-semibold text-white bg-warning hover:bg-warning rounded-lg transition active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {reattemptLoading ? 'جاري الحفظ...' : 'تأكيد إعادة الجدولة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShippingParcelDetails;
