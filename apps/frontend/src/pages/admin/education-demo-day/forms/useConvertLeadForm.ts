import { useEffect, useMemo, useRef, useState } from "react";
import type { DemoDayAttendee } from "../types";
import {
  calculateInstallmentSchedule,
  computeDiscountAndFinal,
  generateAutoCredentials,
  getLevelsForAge,
} from "../../education-management/educationSharedHelpers";

export interface ConvertLeadPayload {
  groupId?: string;
  branchId?: string;
  level?: string;
  age?: number;
  paymentMethod?: "CASH" | "INSTALLMENTS";
  installmentCount?: number;
  installments?: Array<{ installmentNumber: number; amount: number; dueDate: string; status: string }>;
  discountType?: "NONE" | "SIBLINGS" | "SEASONAL" | "CUSTOM";
  discountAmount?: number;
  finalAmount?: number;
  autoGenerateCredentials?: boolean;
  username?: string;
  password?: string;
  packageId?: string;
  teacherId?: string;
  amountPaid?: number;
}

export interface ConvertLeadGroupOption {
  id: string;
  name: string;
  branchId?: string | null;
  level?: string | null;
  scheduleSlots?: Array<{ dayOfWeek: string; startTime: string; endTime: string }>;
  maxStudents?: number;
  studentCount?: number;
}

export interface ConvertLeadErrors {
  age?: string;
  amountPaid?: string;
  discountValue?: string;
  form?: string;
}

export type ConvertLeadFieldErrorKey = "age" | "amountPaid" | "discountValue";

export interface UseConvertLeadFormArgs {
  isOpen: boolean;
  attendee: DemoDayAttendee | null;
  packages: { id: string; name: string; price: number; hoursCount: number }[];
  groups: ConvertLeadGroupOption[];
  branches: Array<{ id: string; name: string; city?: string }>;
  isEn: boolean;
  onConvert: (data: ConvertLeadPayload) => Promise<void>;
  onClose: () => void;
}

export function useConvertLeadForm({
  isOpen,
  attendee,
  packages,
  groups,
  branches,
  isEn,
  onConvert,
  onClose,
}: UseConvertLeadFormArgs) {
  const [branchId, setBranchId] = useState("");
  const [age, setAge] = useState<number | "">("");
  const [level, setLevel] = useState("");
  const [groupId, setGroupId] = useState("");
  const [packageId, setPackageId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [discountType, setDiscountType] = useState<"NONE" | "SIBLINGS" | "SEASONAL" | "CUSTOM">("NONE");
  const [discountValue, setDiscountValue] = useState<number | "">("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "INSTALLMENTS">("CASH");
  const [installmentCount, setInstallmentCount] = useState(2);
  const [installments, setInstallments] = useState<
    Array<{ installmentNumber: number; amount: number; dueDate: string; status: string }>
  >([]);
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [autoCredentials, setAutoCredentials] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errors, setErrors] = useState<ConvertLeadErrors>({});

  useEffect(() => {
    if (!attendee || !isOpen) return;
    const initAge = attendee.age ?? "";
    const suggested = getLevelsForAge(initAge !== "" ? initAge : undefined, packages);
    const creds = generateAutoCredentials(attendee.studentName, attendee.phone);
    setAge(initAge);
    setBranchId(attendee.branchId || branches[0]?.id || "");
    setLevel(suggested.levels[0]?.name || attendee.grade || "");
    setGroupId("");
    setPackageId("");
    setTeacherId("");
    setDiscountType("NONE");
    setDiscountValue("");
    setPaymentMethod("CASH");
    setInstallmentCount(2);
    setInstallments([]);
    setAmountPaid(0);
    setAutoCredentials(true);
    setUsername(creds.username);
    setPassword(creds.password);
    setCopied(false);
    setErrors({});
    // Once per opening: a list that loads again must not wipe what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attendee?.id, isOpen]);

  const ageLevels = useMemo(
    () => getLevelsForAge(age !== "" ? age : undefined, packages),
    [age, packages],
  );

  const filteredGroups = useMemo(
    () => (!branchId ? groups : groups.filter((g) => !g.branchId || g.branchId === branchId)),
    [groups, branchId],
  );

  useEffect(() => {
    if (groupId && !filteredGroups.some((g) => g.id === groupId)) {
      setGroupId("");
    }
  }, [filteredGroups, groupId]);

  const selectedPackage = packages.find((p) => p.id === packageId) || null;
  const basePrice = selectedPackage?.price || 0;

  const financial = useMemo(() => {
    const rawDisc = typeof discountValue === "number" ? discountValue : 0;
    return computeDiscountAndFinal(basePrice, discountType, rawDisc);
  }, [basePrice, discountType, discountValue]);

  useEffect(() => {
    if (!packageId) return;
    if (paymentMethod === "INSTALLMENTS" && financial.finalAmount > 0) {
      const schedule = calculateInstallmentSchedule(financial.finalAmount, installmentCount);
      setInstallments(
        schedule.map((s) => ({
          installmentNumber: s.installmentNumber,
          amount: s.amount,
          dueDate: s.dueDate,
          status: "PENDING",
        })),
      );
      setAmountPaid(schedule[0]?.amount || 0);
    } else if (paymentMethod === "CASH") {
      setInstallments([]);
      setAmountPaid(financial.finalAmount);
    }
  }, [packageId, paymentMethod, installmentCount, financial.finalAmount]);

  const handlePackageChange = (nextId: string) => {
    setPackageId(nextId);
    setErrors((p) => ({ ...p, amountPaid: undefined, discountValue: undefined }));
    // Packages are the center's levels: a suggested level follows the package, a typed one stays.
    const levels = getLevelsForAge(undefined, packages).levels;
    if (nextId && (!level.trim() || levels.some((l) => l.name === level))) {
      setLevel(levels.find((l) => l.id === nextId)?.name || attendee?.grade || "");
    }
    if (!nextId) {
      setInstallments([]);
      setPaymentMethod("CASH");
      setDiscountType("NONE");
      setDiscountValue("");
      setAmountPaid(0);
    }
  };

  const handleDueDateChange = (index: number, dueDate: string) => {
    setInstallments((prev) => prev.map((inst, i) => (i === index ? { ...inst, dueDate } : inst)));
  };

  const handleGenerateCredentials = () => {
    if (!attendee) return;
    const creds = generateAutoCredentials(attendee.studentName, attendee.phone);
    setUsername(creds.username);
    setPassword(creds.password);
  };

  const handleCopyCredentials = () => {
    const text = `${isEn ? "Username:" : "اسم المستخدم:"} ${username}\n${isEn ? "Password:" : "كلمة المرور:"} ${password}`;
    navigator.clipboard?.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const remaining = packageId ? Math.max(0, financial.finalAmount - (Number(amountPaid) || 0)) : 0;

  const submit = async (): Promise<ConvertLeadFieldErrorKey | null> => {
    if (savingRef.current) return null;
    const nextErrors: ConvertLeadErrors = {};
    if (age !== "" && (Number(age) < 3 || Number(age) > 99)) {
      nextErrors.age = isEn ? "Age must be between 3 and 99" : "السن لازم يكون بين 3 و 99";
    }
    if ((packageId || groupId) && (!Number.isFinite(Number(amountPaid)) || Number(amountPaid) < 0)) {
      nextErrors.amountPaid = isEn ? "Enter a valid amount" : "أدخل مبلغاً صحيحاً";
    }
    if (packageId && discountType === "CUSTOM" && typeof discountValue === "number" && discountValue < 0) {
      nextErrors.discountValue = isEn ? "Discount cannot be negative" : "قيمة الخصم لا يمكن أن تكون سالبة";
    }
    if (nextErrors.age || nextErrors.amountPaid || nextErrors.discountValue) {
      setErrors(nextErrors);
      if (nextErrors.age) return "age";
      if (nextErrors.amountPaid) return "amountPaid";
      return "discountValue";
    }

    savingRef.current = true;
    setSaving(true);
    setErrors({});
    try {
      await onConvert({
        groupId: groupId || undefined,
        branchId: branchId || undefined,
        level: level.trim() || undefined,
        age: age !== "" ? Number(age) : undefined,
        paymentMethod: packageId ? paymentMethod : "CASH",
        installmentCount: packageId && paymentMethod === "INSTALLMENTS" ? installmentCount : 1,
        installments: packageId && paymentMethod === "INSTALLMENTS" ? installments : undefined,
        discountType: packageId ? discountType : "NONE",
        discountAmount: packageId ? financial.discountAmount : 0,
        finalAmount: packageId ? financial.finalAmount : 0,
        autoGenerateCredentials: autoCredentials,
        username: autoCredentials ? username : undefined,
        password: autoCredentials ? password : undefined,
        packageId: packageId || undefined,
        teacherId: teacherId || undefined,
        amountPaid: packageId || groupId ? Math.max(0, Number(amountPaid) || 0) : 0,
      });
      onClose();
      return null;
    } catch (err: unknown) {
      setErrors({
        form: err instanceof Error
          ? err.message
          : isEn
            ? "Failed to convert lead"
            : "فشل تحويل العميل إلى طالب",
      });
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return {
    branchId, setBranchId,
    age, setAge,
    level, setLevel,
    groupId, setGroupId,
    packageId,
    teacherId, setTeacherId,
    discountType, setDiscountType,
    discountValue, setDiscountValue,
    paymentMethod, setPaymentMethod,
    installmentCount, setInstallmentCount,
    installments,
    amountPaid, setAmountPaid,
    autoCredentials, setAutoCredentials,
    username, setUsername,
    password, setPassword,
    copied,
    saving,
    errors, setErrors,
    ageLevels,
    filteredGroups,
    basePrice,
    financial,
    remaining,
    handlePackageChange,
    handleDueDateChange,
    handleGenerateCredentials,
    handleCopyCredentials,
    submit,
  };
}
