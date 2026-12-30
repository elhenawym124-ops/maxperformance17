import { useEffect, useMemo, useRef, useState } from "react";
import { fetchDues, recordPayment, validateCoupon } from "../api";
import { money, todayInput } from "../shared";
import type { DuesResponse } from "../types";
import type { RecordTarget } from "./DueTargetField";

export const targetKeyOf = (t: RecordTarget): string =>
  t.enrollmentId ? `E:${t.enrollmentId}` : `G:${t.groupMemberId}`;

export interface UseRecordPaymentFormArgs {
  preset?: RecordTarget | null;
  isEn: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function useRecordPaymentForm({
  preset,
  isEn,
  onClose,
  onSaved,
}: UseRecordPaymentFormArgs) {
  const today = useMemo(() => todayInput(), []);

  const [dues, setDues] = useState<DuesResponse | null>(null);
  const [loading, setLoading] = useState(!preset);
  const [targetKey, setTargetKey] = useState(preset ? targetKeyOf(preset) : "");
  const [amount, setAmount] = useState<string>(
    preset ? String(Math.max(0, preset.remaining)) : ""
  );
  const [method, setMethod] = useState("CASH");
  const [paidAt, setPaidAt] = useState(today);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponPreview, setCouponPreview] = useState<{
    code: string;
    discountAmount: number;
    finalAmount: number;
  } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ target?: string; amount?: string }>({});

  const savingRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (preset) return;
    let alive = true;
    setLoading(true);
    fetchDues()
      .then((data) => {
        if (!alive) return;
        setDues(data);
      })
      .catch((e) =>
        alive && setError(e.message || (isEn ? "Failed to load dues" : "فشل تحميل المستحقات"))
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [preset, isEn]);

  const targets = useMemo<RecordTarget[]>(() => {
    if (preset) return [preset];
    if (!dues) return [];
    const enrollmentTargets = dues.enrollments.map((item) => ({
      enrollmentId: item.enrollmentId,
      studentId: item.studentId,
      packageId: item.packageId,
      studentName: item.studentName,
      label: `${item.studentName}${item.packageName ? ` - ${item.packageName}` : ""}`,
      remaining: item.remaining,
    }));
    const groupTargets = dues.groupRenewals.map((item) => ({
      groupMemberId: item.groupMemberId,
      studentId: item.studentId,
      groupId: item.groupId,
      studentName: item.studentName,
      label: `${item.studentName} - ${item.groupName}`,
      remaining: Math.max(0, item.remaining),
    }));
    return [...enrollmentTargets, ...groupTargets];
  }, [dues, preset]);

  const selectedTarget = useMemo(
    () => targets.find((t) => targetKeyOf(t) === targetKey) || null,
    [targets, targetKey]
  );

  const clearCouponState = () => {
    setCouponPreview(null);
    setCouponError("");
  };

  const handleSelectTarget = (next: RecordTarget) => {
    setTargetKey(targetKeyOf(next));
    setAmount(String(Math.max(0, next.remaining)));
    setFieldErrors({});
    setError("");
    clearCouponState();
  };

  const handleClearTarget = () => {
    setTargetKey("");
    setAmount("");
    setFieldErrors({});
    setError("");
    clearCouponState();
  };

  const handleAmountChange = (val: string) => {
    setAmount(val);
    if (fieldErrors.amount) setFieldErrors((prev) => ({ ...prev, amount: undefined }));
    if (couponPreview || couponError) clearCouponState();
  };

  const applyCoupon = async () => {
    if (!couponCode.trim() || !selectedTarget) return;
    setCouponBusy(true);
    setCouponError("");
    try {
      const result = await validateCoupon({
        code: couponCode.trim(),
        amount: Number(amount) || selectedTarget.remaining || 0,
        studentId: selectedTarget.studentId,
        packageId: selectedTarget.packageId || undefined,
        groupId: selectedTarget.groupId,
      });
      setCouponPreview(result);
    } catch (e: any) {
      setCouponPreview(null);
      setCouponError(e.message || (isEn ? "Invalid code" : "كود غير صالح"));
    } finally {
      setCouponBusy(false);
    }
  };

  const submit = async (): Promise<"target" | "amount" | null> => {
    if (savingRef.current) return null;
    setError("");
    setSuccess("");

    if (!selectedTarget) {
      setFieldErrors({ target: isEn ? "Select a due item first" : "اختر المستحق أولاً" });
      return "target";
    }

    const value = Number(amount);
    if (amount.trim() === "" || !Number.isFinite(value) || value <= 0) {
      setFieldErrors({ amount: isEn ? "Enter a valid amount" : "أدخل مبلغاً صحيحاً" });
      return "amount";
    }

    if (value > selectedTarget.remaining + 0.01) {
      setFieldErrors({
        amount: isEn
          ? `Amount exceeds the remaining balance (${money(selectedTarget.remaining)} EGP)`
          : `المبلغ أكبر من المتبقي (${money(selectedTarget.remaining)} ج.م)`,
      });
      return "amount";
    }

    setFieldErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const payment = await recordPayment({
        enrollmentId: selectedTarget.enrollmentId,
        groupMemberId: selectedTarget.groupMemberId,
        amount: value,
        method,
        // A date alone means midnight and sorts the payment under today's earlier ones.
        paidAt: paidAt === today ? undefined : paidAt,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        ...(couponPreview ? { couponCode: couponPreview.code } : {}),
      } as Parameters<typeof recordPayment>[0]);
      setSucceeded(true);
      setSuccess(
        isEn
          ? `Payment ${payment.paymentNumber} recorded`
          : `تم تسجيل الدفعة ${payment.paymentNumber}`
      );
      onSaved();
      closeTimerRef.current = setTimeout(onClose, 900);
    } catch (e: any) {
      savingRef.current = false;
      setSaving(false);
      setError(e.message || (isEn ? "Failed to record payment" : "فشل تسجيل الدفعة"));
    }
    return null;
  };

  const afterPayment = selectedTarget
    ? Math.max(0, Math.round((selectedTarget.remaining - (Number(amount) || 0)) * 100) / 100)
    : null;

  return {
    today,
    loading,
    targets,
    selectedTarget,
    amount,
    method,
    setMethod,
    paidAt,
    setPaidAt,
    reference,
    setReference,
    notes,
    setNotes,
    couponCode,
    setCouponCode,
    couponPreview,
    couponError,
    couponBusy,
    saving,
    succeeded,
    error,
    success,
    fieldErrors,
    afterPayment,
    clearCouponState,
    handleSelectTarget,
    handleClearTarget,
    handleAmountChange,
    applyCoupon,
    submit,
  };
}
