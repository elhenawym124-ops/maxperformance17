import { useEffect, useMemo, useRef, useState } from "react";
import type {
  EducationCustomDiscount,
  EducationEnrollment,
  EducationPackage,
  EducationStudent,
  EducationTeacher,
} from "../types";
import { api, fetchJson, getAuthHeaders } from "../api";
import {
  calculateInstallmentSchedule,
  computeDiscountAndFinal,
  DEFAULT_EDUCATION_DISCOUNTS,
} from "../educationSharedHelpers";

export interface EnrollmentGroupOption {
  id: string;
  name: string;
  teacherId?: string | null;
  teacherName?: string | null;
  subjectId?: string;
  branchId?: string | null;
  capacity?: number;
  activeMembers?: number;
}

export interface QuickStudentInput {
  firstName: string;
  lastName: string;
  guardianName: string;
  guardianPhone: string;
}

export interface UseEnrollmentFormArgs {
  enrollment?: Partial<EducationEnrollment> | null;
  students: EducationStudent[];
  packages: EducationPackage[];
  teachers: EducationTeacher[];
  groups: EnrollmentGroupOption[];
  customDiscounts?: EducationCustomDiscount[];
  isEn: boolean;
  onSave: (d: Partial<EducationEnrollment>) => Promise<void>;
  onAddNewStudent?: (d: Partial<EducationStudent>) => Promise<EducationStudent | null>;
}

export function useEnrollmentForm({
  enrollment, students, packages, teachers, groups, customDiscounts: initialCustomDiscounts, isEn, onSave, onAddNewStudent,
}: UseEnrollmentFormArgs) {
  const isEdit = Boolean(enrollment?.id);
  const [activeDiscounts, setActiveDiscounts] = useState<EducationCustomDiscount[]>(initialCustomDiscounts || []);

  useEffect(() => {
    if (isEdit) return;
    if (initialCustomDiscounts && initialCustomDiscounts.length > 0) {
      setActiveDiscounts(initialCustomDiscounts);
      return;
    }
    let alive = true;
    fetchJson(api("settings/discounts"))
      .then((data) => {
        if (alive) setActiveDiscounts(Array.isArray(data) && data.length > 0 ? data : DEFAULT_EDUCATION_DISCOUNTS);
      })
      .catch(() => {
        if (alive) setActiveDiscounts(DEFAULT_EDUCATION_DISCOUNTS);
      });
    return () => { alive = false; };
  }, [initialCustomDiscounts, isEdit]);

  const [groupId, setGroupId] = useState<string>(String((enrollment as any)?.groupId || ""));
  const [form, setForm] = useState({
    studentId: "", packageId: "", teacherId: "", amountPaid: 0, expiresAt: "", notes: "",
    ...enrollment,
    paymentStatus: enrollment?.paymentStatus === "PAID" ? "COMPLETED" : enrollment?.paymentStatus || "PENDING",
  });
  const [discountType, setDiscountType] = useState<string>(enrollment?.discountType || "NONE");
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoMessage, setPromoMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [discountValue, setDiscountValue] = useState<number | "">(enrollment?.discountAmount ? Number(enrollment.discountAmount) : "");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "INSTALLMENTS">(enrollment?.paymentMethod || "CASH");
  const [installmentCount, setInstallmentCount] = useState<number>(
    enrollment?.installmentCount && enrollment.installmentCount > 1 ? enrollment.installmentCount : 3
  );
  const [installments, setInstallments] = useState<Array<{ installmentNumber: number; amount: number; dueDate: string; status: string }>>(
    (enrollment?.installments as any) || []
  );
  const [localStudents, setLocalStudents] = useState<EducationStudent[]>(students);
  useEffect(() => { setLocalStudents(students); }, [students]);

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const selectedPackage = packages.find((p) => p.id === form.packageId);
  const basePrice = selectedPackage?.price || 0;
  const isGroupPackage = (selectedPackage?.packageType || "GROUP") === "GROUP";
  const availableGroups = groups.filter(
    (g) => !selectedPackage?.subjectId || !g.subjectId || String(g.subjectId) === String(selectedPackage.subjectId)
  );
  const selectedStudent = localStudents.find((s) => s.id === form.studentId) || null;
  const studentSiblingCount = useMemo(() => {
    if (!selectedStudent?.customerId) return 1;
    return localStudents.filter((s) => s.customerId === selectedStudent.customerId).length;
  }, [localStudents, selectedStudent]);

  const financial = useMemo(() => {
    const rawDisc = typeof discountValue === "number" ? discountValue : 0;
    return computeDiscountAndFinal(basePrice, discountType, rawDisc, activeDiscounts);
  }, [basePrice, discountType, discountValue, activeDiscounts]);

  const handleDiscountTypeChange = (newType: string) => {
    setDiscountType(newType);
    setPromoMessage(null);
    if (newType === "NONE") {
      setDiscountValue("");
    } else if (newType === "CUSTOM") {
      setDiscountValue(typeof discountValue === "number" ? discountValue : 0);
    } else {
      const matched = activeDiscounts.find((d) => d.id === newType);
      if (matched) {
        if (matched.type === "PERCENTAGE") {
          const rate = Math.min(100, Math.max(0, Number(matched.value) || 0)) / 100;
          setDiscountValue(Math.round(basePrice * rate));
        } else {
          setDiscountValue(Math.min(basePrice, Number(matched.value) || 0));
        }
      }
    }
  };

  const handleApplyPromoCode = () => {
    if (!promoCodeInput.trim()) return;
    const clean = promoCodeInput.trim().toUpperCase();
    const matched = activeDiscounts.find((d) => d && d.code && d.code.toUpperCase() === clean && d.isActive !== false);
    if (matched) {
      handleDiscountTypeChange(matched.id);
      setPromoMessage({
        text: isEn ? `Applied: ${matched.nameEn || matched.nameAr}` : `تم تطبيق الكود: ${matched.nameAr}`,
        isError: false,
      });
    } else {
      setPromoMessage({
        text: isEn ? "Invalid or inactive code" : "كود الخصم غير صحيح أو غير مفعّل",
        isError: true,
      });
    }
  };

  useEffect(() => {
    if (isEdit) return;
    if (paymentMethod === "INSTALLMENTS" && financial.finalAmount > 0) {
      const schedule = calculateInstallmentSchedule(financial.finalAmount, installmentCount);
      setInstallments(
        schedule.map((s) => ({ installmentNumber: s.installmentNumber, amount: s.amount, dueDate: s.dueDate, status: "PENDING" }))
      );
      setForm((prev) => ({ ...prev, amountPaid: schedule[0]?.amount || 0 }));
    } else if (paymentMethod === "CASH") {
      setInstallments([]);
      setForm((prev) => ({ ...prev, amountPaid: financial.finalAmount }));
    }
  }, [paymentMethod, installmentCount, financial.finalAmount, isEdit]);

  const handleDueDateChange = (index: number, newDate: string) => {
    setInstallments((prev) => prev.map((inst, i) => (i === index ? { ...inst, dueDate: newDate } : inst)));
  };

  const matchingTeachers = selectedPackage?.subjectId
    ? teachers.filter((t) => t.subjectRates?.some((sr) => sr.subjectId === selectedPackage.subjectId))
    : teachers;
  const filteredTeachers = matchingTeachers.length > 0 ? matchingTeachers : teachers;
  const activeStudents = useMemo(() => localStudents.filter((s) => s.isActive), [localStudents]);

  const quickCreateStudent = async (input: QuickStudentInput): Promise<{ ok: boolean; error?: string }> => {
    const body = {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      guardianName: input.guardianName.trim(),
      guardianPhone: input.guardianPhone.trim(),
    };
    try {
      let created: EducationStudent | null = null;
      if (onAddNewStudent) {
        created = await onAddNewStudent(body as Partial<EducationStudent>);
      } else {
        const res = await fetch(api("students"), { method: "POST", headers: getAuthHeaders(), body: JSON.stringify(body) });
        const d = await res.json();
        if (d.success && d.data) created = d.data;
        else return { ok: false, error: d.error || (isEn ? "Failed to create student" : "فشل إنشاء الطالب") };
      }
      if (!created) return { ok: false };
      setLocalStudents((prev) => (prev.some((s) => s.id === created!.id) ? prev : [created!, ...prev]));
      setForm((prev) => ({ ...prev, studentId: created!.id }));
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message || (isEn ? "Failed to create student" : "فشل إنشاء الطالب") };
    }
  };

  const submit = async (): Promise<"studentId" | "packageId" | null> => {
    if (savingRef.current) return null;
    if (!isEdit) {
      if (!selectedStudent) return "studentId";
      if (!form.packageId) return "packageId";
    }
    savingRef.current = true;
    setSaving(true);
    try {
      if (isEdit) {
        await onSave({
          id: enrollment!.id,
          teacherId: form.teacherId || null,
          expiresAt: (form.expiresAt || null) as any,
          notes: (form as any).notes || null,
        });
      } else {
        const paid = Number(form.amountPaid) || 0;
        const final = financial.finalAmount;
        const paymentStatus = paid >= final && final > 0 ? "COMPLETED" : paid > 0 ? "PARTIALLY_PAID" : "PENDING";
        await onSave({
          ...form,
          paymentStatus,
          paymentMethod,
          installmentCount: paymentMethod === "INSTALLMENTS" ? installmentCount : 1,
          installments: paymentMethod === "INSTALLMENTS" ? (installments as EducationEnrollment["installments"]) : undefined,
          discountType,
          discountAmount: financial.discountAmount,
          finalAmount: financial.finalAmount,
          teacherId: form.teacherId || null,
          groupId: groupId || null,
          expiresAt: (form.expiresAt || null) as any,
          notes: (form as any).notes || null,
        });
      }
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const remaining = Math.max(0, financial.finalAmount - (Number(form.amountPaid) || 0));

  return {
    isEdit, activeDiscounts, form, setForm, groupId, setGroupId, discountType, discountValue, setDiscountValue,
    promoCodeInput, setPromoCodeInput, promoMessage, paymentMethod, setPaymentMethod, installmentCount,
    setInstallmentCount, installments, selectedPackage, basePrice, isGroupPackage, availableGroups,
    selectedStudent, studentSiblingCount, financial, remaining, filteredTeachers, activeStudents, saving,
    handleDiscountTypeChange, handleApplyPromoCode, handleDueDateChange, quickCreateStudent, submit,
  };
}
