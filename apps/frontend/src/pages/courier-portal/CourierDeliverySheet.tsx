import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  XMarkIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  CloudArrowUpIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import courierPortalApi, {
  canSendLater,
  FailureReason,
  FALLBACK_FAILURE_REASONS,
} from './services/courierPortalApi';
import { dropRefused, enqueueAction, newLocalId } from './services/offlineQueue';
import { recipientOf } from '../shipping/couriers/recipient';
import { ProofPhotoInput } from './ProofPhotoInput';
import { DateInput } from '../../components/ui/DateInput';

export type DeliverySheetActionType = 'DELIVERED' | 'FAILED' | 'DELAYED';

interface CourierDeliverySheetProps {
  isOpen: boolean;
  onClose: () => void;
  runId: string;
  shipment: any;
  otpRequired?: boolean;
  /** The company asks for a photo whenever a parcel is not delivered */
  photoRequired?: boolean;
  onActionComplete: (result: {
    status: DeliverySheetActionType;
    collectedAmount?: number;
    shipmentId: string;
    queued?: boolean;
  }) => void;
}

export const CourierDeliverySheet: React.FC<CourierDeliverySheetProps> = ({
  isOpen,
  onClose,
  runId,
  shipment,
  otpRequired = false,
  photoRequired = false,
  onActionComplete,
}) => {
  const navigate = useNavigate();
  const [actionType, setActionType] = useState<DeliverySheetActionType>('DELIVERED');
  const [collectedAmount, setCollectedAmount] = useState<number>(0);
  const [otp, setOtp] = useState<string>('');
  const [failureReasons, setFailureReasons] = useState<FailureReason[]>(FALLBACK_FAILURE_REASONS);
  const [failureReasonCode, setFailureReasonCode] = useState<string>('');
  const [nextAttemptDate, setNextAttemptDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [photo, setPhoto] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Initialize values when shipment changes or modal opens
  useEffect(() => {
    if (shipment) {
      const orderTotal = Number(shipment.order?.total ?? shipment.codAmount ?? 0);
      setCollectedAmount(orderTotal);
      setOtp('');
      setNotes('');
      setPhoto('');
      setFailureReasonCode(failureReasons[0]?.code || "CUSTOMER_UNAVAILABLE");
      // default next attempt date to tomorrow
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      setNextAttemptDate(tomorrow.toISOString().split('T')[0] || '');
      setActionType('DELIVERED');
    }
  }, [shipment, isOpen]);

  // Load failure reasons from API
  useEffect(() => {
    let isMounted = true;
    courierPortalApi
      .getFailureReasons()
      .then((res) => {
        if (isMounted && res.data && res.data.length > 0) {
          setFailureReasons(res.data);
          setFailureReasonCode(res.data[0]?.code || "CUSTOMER_UNAVAILABLE");
        }
      })
      .catch(() => {
        // fallback already populated
      });
    return () => {
      isMounted = false;
    };
  }, []);

  if (!isOpen || !shipment) return null;

  const { name, number } = recipientOf(shipment);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    // Validations
    if (actionType === 'DELIVERED') {
      if (otpRequired && !/^\d{4}$/.test(otp.trim())) {
        toast.error('يرجى إدخال رمز التحقق (OTP) المكون من 4 أرقام الذي استلمه العميل');
        return;
      }
      if (collectedAmount < 0 || isNaN(collectedAmount)) {
        toast.error('يرجى تحديد المبلغ المحصل بشكل صحيح');
        return;
      }
    } else if (actionType === 'FAILED') {
      if (!failureReasonCode) {
        toast.error('يرجى اختيار سبب تعذر التسليم');
        return;
      }
    } else if (actionType === 'DELAYED') {
      if (!nextAttemptDate) {
        toast.error('يرجى تحديد تاريخ إعادة المحاولة');
        return;
      }
    }

    if (photoRequired && actionType !== 'DELIVERED' && !photo) {
      toast.error('التقط صورة الإثبات أولاً');
      return;
    }

    setSubmitting(true);

    const payload = {
      localId: newLocalId(),
      status: actionType,
      collectedAmount: actionType === 'DELIVERED' ? Number(collectedAmount) : 0,
      otp: actionType === 'DELIVERED' && otp.trim() ? otp.trim() : undefined,
      failureReasonCode: actionType === 'FAILED' ? failureReasonCode : undefined,
      notes: notes.trim() || undefined,
      photo: photo || undefined,
      nextAttemptDate: actionType !== 'DELIVERED' ? nextAttemptDate : undefined,
    };

    const saveForLater = async () => {
      try {
        await enqueueAction({ runId, shipmentId: shipment.id, label: `${number} - ${name}`, ...payload });
        toast.info('العملية محفوظة على الموبايل وستُرسل تلقائياً عند عودة الاتصال', {
          icon: <CloudArrowUpIcon className="w-5 h-5 text-warning" />,
        });
        onActionComplete({
          status: actionType,
          collectedAmount: payload.collectedAmount,
          shipmentId: shipment.id,
          queued: true,
        });
        onClose();
      } catch {
        toast.error('تعذر حفظ العملية على الموبايل، لم تُسجل');
      }
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await saveForLater();
        return;
      }
      await courierPortalApi.updateDeliveryAction(runId, shipment.id, payload);
      void dropRefused(shipment.id);
      toast.success(
        actionType === 'DELIVERED'
          ? 'تم تسجيل التسليم بنجاح'
          : actionType === 'DELAYED'
          ? 'تم تأجيل موعد التسليم'
          : 'تم تسجيل تعذر التسليم / مرتجع'
      );
      onActionComplete({
        status: actionType,
        collectedAmount: payload.collectedAmount,
        shipmentId: shipment.id,
        queued: false,
      });
      onClose();
    } catch (err: any) {
      if (canSendLater(err)) {
        await saveForLater();
        if (err?.response?.status === 401) navigate('/courier-portal/login', { replace: true });
      } else {
        // Refused (wrong code, already delivered…): the sheet stays open to correct it
        toast.error(err.response.data?.message || 'تعذر تسجيل العملية');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4">
      <div
        className="w-full sm:max-w-md bg-white dark:bg-muted border-t sm:border border-border dark:border-border rounded-t-3xl sm:rounded-xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border dark:border-border sticky top-0 bg-white/95 dark:bg-muted backdrop-blur z-10">
          <div>
            <h3 className="font-bold text-base text-foreground dark:text-muted-foreground">
              تحديث حالة الشحنة
            </h3>
            <p className="text-xs text-muted-foreground dark:text-muted-foreground mt-0.5">
              طلب <span className="font-mono font-semibold">{number}</span> - {name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground rounded-lg"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Action Type Segmented Tabs */}
        <div className="p-4 pb-2">
          <div className="grid grid-cols-3 gap-1.5 bg-muted dark:bg-muted p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActionType('DELIVERED')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 text-xs font-semibold rounded-lg transition ${
                actionType === 'DELIVERED'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-muted-foreground dark:text-muted-foreground hover:bg-white/50 dark:hover:bg-muted'
              }`}
            >
              <CheckCircleIcon className="w-4 h-4" />
              <span>تم التسليم</span>
            </button>
            <button
              type="button"
              onClick={() => setActionType('DELAYED')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 text-xs font-semibold rounded-lg transition ${
                actionType === 'DELAYED'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-muted-foreground dark:text-muted-foreground hover:bg-white/50 dark:hover:bg-muted'
              }`}
            >
              <ClockIcon className="w-4 h-4" />
              <span>تأجيل</span>
            </button>
            <button
              type="button"
              onClick={() => setActionType('FAILED')}
              className={`flex items-center justify-center gap-1.5 py-2 px-1 text-xs font-semibold rounded-lg transition ${
                actionType === 'FAILED'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-muted-foreground dark:text-muted-foreground hover:bg-white/50 dark:hover:bg-muted'
              }`}
            >
              <XCircleIcon className="w-4 h-4" />
              <span>تعذر / مرتجع</span>
            </button>
          </div>
        </div>

        {/* Action Form */}
        <form onSubmit={handleSubmit} className="p-4 pt-2 space-y-4 flex-1">
          {actionType === 'DELIVERED' && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                  المبلغ المحصل نقداً (COD)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    value={collectedAmount}
                    onChange={(e) => setCollectedAmount(parseFloat(e.target.value) || 0)}
                    className="w-full ps-3.5 pe-10 py-2.5 text-base font-mono font-bold rounded-xl border border-border dark:border-border bg-muted dark:bg-muted text-foreground dark:text-muted-foreground focus:ring-2 focus:ring-success"
                    placeholder="0.00"
                  />
                  <span className="absolute end-3 top-3 text-xs text-muted-foreground font-mono">ج.م</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  المبلغ المطلوب طبقاً للمانيفست: <span className="font-mono font-semibold">{shipment.order?.total ?? shipment.codAmount ?? 0}</span> ج.م
                </p>
              </div>

              {otpRequired && (
                <div>
                  <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                    كود تسليم العميل (OTP) <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full px-3.5 py-2.5 text-center text-lg font-mono tracking-widest font-bold rounded-xl border border-border dark:border-border bg-muted dark:bg-muted text-foreground dark:text-muted-foreground focus:ring-2 focus:ring-success"
                    placeholder="••••"
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    الكود المكون من 4 أرقام المرسل للعميل عبر واتساب أو الرسائل النصية
                  </p>
                </div>
              )}
            </div>
          )}

          {actionType === 'FAILED' && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                  سبب تعذر التسليم <span className="text-destructive">*</span>
                </label>
                <select
                  value={failureReasonCode}
                  onChange={(e) => setFailureReasonCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-border dark:border-border bg-white dark:bg-muted text-foreground dark:text-muted-foreground focus:ring-2 focus:ring-destructive"
                >
                  {failureReasons.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                  تاريخ المحاولة القادمة (اختياري)
                </label>
                <DateInput
                  
                  value={nextAttemptDate}
                  onChange={(e) => setNextAttemptDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-border dark:border-border bg-white dark:bg-muted text-foreground dark:text-muted-foreground focus:ring-2 focus:ring-destructive"
                />
              </div>
            </div>
          )}

          {actionType === 'DELAYED' && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
                  الموعد البديل المتفق عليه <span className="text-destructive">*</span>
                </label>
                <DateInput
                  
                  value={nextAttemptDate}
                  onChange={(e) => setNextAttemptDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-border dark:border-border bg-white dark:bg-muted text-foreground dark:text-muted-foreground focus:ring-2 focus:ring-warning"
                />
              </div>
            </div>
          )}

          <ProofPhotoInput
            photo={photo}
            onChange={setPhoto}
            required={photoRequired && actionType !== 'DELIVERED'}
          />

          {/* Notes field for all options */}
          <div>
            <label className="block text-xs font-medium text-foreground dark:text-muted-foreground mb-1">
              ملاحظات المندوب (اختياري)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="أي تفاصيل تخص العميل، التوقيت، أو العنوان..."
              className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-border dark:border-border bg-white dark:bg-muted text-foreground dark:text-muted-foreground focus:ring-2 focus:ring-primary"
            />
          </div>

          {/* Action Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className={`w-full py-3 px-4 rounded-xl font-bold text-sm text-white shadow transition flex items-center justify-center gap-2 active:scale-[0.98] ${
                actionType === 'DELIVERED'
                  ? 'bg-emerald-600 hover:bg-success'
                  : actionType === 'DELAYED'
                  ? 'bg-amber-600 hover:bg-warning'
                  : 'bg-rose-600 hover:bg-destructive'
              } disabled:opacity-50`}
            >
              {submitting ? (
                <span>جاري الحفظ...</span>
              ) : (
                <span>
                  {actionType === 'DELIVERED'
                    ? 'تأكيد التسليم والتحصيل'
                    : actionType === 'DELAYED'
                    ? 'تأكيد تأجيل الاستلام'
                    : 'تأكيد تعذر التسليم'}
                </span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CourierDeliverySheet;
