import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { Customer, EducationStudent } from "../types";
import { api, getAuthHeaders } from "../api";
import {
  generateAutoCredentials,
  generateGuardianDefaultEmail,
  getLevelsForAge,
} from "../educationSharedHelpers";
import type { GuardianMode, SelectedGuardian, StudentGuardianErrors } from "./StudentGuardianField";
import { isValidEgyptPhone } from "./fieldStyles";

export interface StudentFieldErrors extends StudentGuardianErrors {
  firstName?: string;
  studentPhone?: string;
}

export interface UseStudentFormArgs {
  student?: Partial<EducationStudent> | null;
  customers: Customer[];
  branches: { id: string; name: string }[];
  packages: Array<{ id: string; name: string; levelNumber?: number | null; ageFrom?: number | null; ageTo?: number | null }>;
  isEn: boolean;
  onCustomerSearch: (q: string) => void;
  onSave: (d: Partial<EducationStudent>) => Promise<EducationStudent | null | void>;
}

export function useStudentForm({
  student,
  customers,
  branches,
  packages,
  isEn,
  onCustomerSearch,
  onSave,
}: UseStudentFormArgs) {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    grade: "",
    notes: "",
    customerId: "",
    ...student,
    code: (student as any)?.code || "",
    phone2: (student as any)?.phone2 || "",
    address: (student as any)?.address || "",
    age: (student as any)?.age ?? "",
    branchId: (student as any)?.branchId || "",
    gender: student?.gender
      ? String(student.gender).toUpperCase() === "FEMALE" ? "FEMALE" : "MALE"
      : "MALE",
  });

  // Pages that do not pass branches: ask for them once.
  const [fetchedBranches, setFetchedBranches] = useState<{ id: string; name: string }[]>([]);
  const needsBranches = branches.length === 0;
  const availableBranches = needsBranches ? fetchedBranches : branches;
  useEffect(() => {
    if (!needsBranches) return;
    let alive = true;
    fetch(api("branches?status=ACTIVE"), { headers: getAuthHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (alive && d.success && Array.isArray(d.data)) setFetchedBranches(d.data);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [needsBranches]);

  const initialCustomer =
    student?.customer || customers.find((c) => c.id === (student?.customerId || form.customerId)) || null;

  const [selectedCustomer, setSelectedCustomer] = useState<SelectedGuardian | null>(initialCustomer);
  const [guardianMode, setGuardianMode] = useState<GuardianMode>("EXISTING");
  const [customerSearch, setCustomerSearch] = useState("");
  const [manualGuardian, setManualGuardian] = useState({ name: "", phone: "", phone2: "" });
  const [guardianPhone2, setGuardianPhone2] = useState<string>(
    (student?.customer as any)?.phone2 || (initialCustomer as any)?.phone2 || ""
  );
  const [guardianEmail, setGuardianEmail] = useState<string>(
    student?.customer?.email || (initialCustomer as any)?.email || ""
  );
  const [guardianPassword, setGuardianPassword] = useState("");
  const [generatedCredentials, setGeneratedCredentials] = useState<{ username: string; password: string } | null>(null);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>(() => {
    const saved = student?.subjects;
    if (!Array.isArray(saved)) return [];
    return saved.map((s: any) => (typeof s === "string" ? s : s?.id || s?.name)).filter(Boolean);
  });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<StudentFieldErrors>({});

  const ageLevelsData = getLevelsForAge(form.age, packages);
  const isSelfGuardian = !selectedCustomer && guardianMode === "SELF";
  const isManualGuardian = !selectedCustomer && guardianMode === "NEW";
  const hasAdditionalValues = Boolean(
    student?.id && ((student as any)?.phone2 || (student as any)?.address || student?.notes)
  );

  useEffect(() => {
    const query = customerSearch.trim();
    if (query.length < 2) return;
    const timer = setTimeout(() => onCustomerSearch(query), 250);
    return () => clearTimeout(timer);
  }, [customerSearch, onCustomerSearch]);

  const clearCustomer = () => {
    // The email belongs to the guardian that is being replaced.
    if (selectedCustomer) setGuardianEmail("");
    setForm((prev) => ({ ...prev, customerId: "" }));
    setSelectedCustomer(null);
    setGuardianPhone2("");
    setCustomerSearch("");
  };

  const handleModeChange = (next: GuardianMode) => {
    setGuardianMode(next);
    setErrors((prev) => ({
      ...prev,
      guardianSearch: undefined,
      guardianName: undefined,
      guardianPhone: undefined,
      studentPhone: undefined,
    }));
    if (next === "NEW" || next === "SELF") clearCustomer();
  };

  const handleSelectCustomer = (c: Customer) => {
    setForm((prev) => ({ ...prev, customerId: c.id }));
    setSelectedCustomer(c);
    if (c.email) setGuardianEmail(c.email);
    if (c.phone2) setGuardianPhone2(c.phone2);
    setCustomerSearch("");
    setErrors((prev) => ({ ...prev, guardianSearch: undefined }));
  };

  const handleSwitchToNewWithName = (name: string) => {
    setManualGuardian({ name, phone: "", phone2: "" });
    clearCustomer();
    setGuardianMode("NEW");
    setErrors((prev) => ({ ...prev, guardianSearch: undefined }));
  };

  const effectiveGuardianInfo = () => ({
    phone: isSelfGuardian
      ? form.phone?.trim()
      : isManualGuardian
      ? manualGuardian.phone?.trim()
      : selectedCustomer?.phone?.trim() || form.phone?.trim() || "",
    name: isSelfGuardian
      ? form.firstName?.trim()
      : isManualGuardian
      ? manualGuardian.name?.trim()
      : selectedCustomer?.firstName || form.firstName?.trim() || "",
  });

  const handleGenerateCredentials = () => {
    const { phone, name } = effectiveGuardianInfo();
    const creds = generateAutoCredentials(form.firstName, form.phone || phone, form.code);
    setGeneratedCredentials(creds);
    setGuardianPassword(creds.password);
    setGuardianEmail(generateGuardianDefaultEmail({ phone, name, code: form.code }));
    toast.success(isEn ? "Credentials generated" : "تم توليد بيانات الدخول");
  };

  const handleCopyCredentials = () => {
    const userToCopy = guardianEmail || generatedCredentials?.username || form.code;
    const passToCopy = guardianPassword || generatedCredentials?.password;
    if (!passToCopy) return;
    navigator.clipboard.writeText(
      `${isEn ? "Guardian Email" : "بريد ولي الأمر"}: ${userToCopy}\n${isEn ? "Password" : "كلمة المرور"}: ${passToCopy}`
    );
    toast.success(isEn ? "Copied" : "تم النسخ");
  };

  const toggleSubject = (subId: string, subName?: string) => {
    const active = selectedSubjectIds.includes(subId) || (subName ? selectedSubjectIds.includes(subName) : false);
    setSelectedSubjectIds(
      active ? selectedSubjectIds.filter((id) => id !== subId && id !== subName) : [...selectedSubjectIds, subId]
    );
  };

  const validate = (): keyof StudentFieldErrors | null => {
    if (!form.firstName.trim()) {
      setErrors({ firstName: isEn ? "First name is required" : "الاسم الأول مطلوب" });
      return "firstName";
    }
    if (!selectedCustomer && !form.customerId) {
      if (guardianMode === "SELF") {
        if (!form.phone.trim()) {
          setErrors({
            studentPhone: isEn
              ? "Student phone is required when student is own guardian"
              : "هاتف الطالب مطلوب عندما يكون هو ولي الأمر",
          });
          return "studentPhone";
        }
      } else if (guardianMode === "NEW") {
        if (!manualGuardian.name.trim()) {
          setErrors({ guardianName: isEn ? "Guardian name is required" : "اسم ولي الأمر مطلوب" });
          return "guardianName";
        }
        if (!manualGuardian.phone.trim()) {
          setErrors({ guardianPhone: isEn ? "Guardian phone is required" : "هاتف ولي الأمر مطلوب" });
          return "guardianPhone";
        }
        if (!isValidEgyptPhone(manualGuardian.phone)) {
          setErrors({
            guardianPhone: isEn
              ? "Enter an 11-digit Egyptian number (010/011/012/015)"
              : "أدخل رقم مصري من 11 رقماً يبدأ بـ 010/011/012/015",
          });
          return "guardianPhone";
        }
      } else {
        setErrors({
          guardianSearch: isEn
            ? "Select a guardian or switch to New / The student"
            : "اختر ولي أمر أو انتقل إلى «جديد» أو «الطالب نفسه»",
        });
        return "guardianSearch";
      }
    }
    setErrors({});
    return null;
  };

  const submit = async (): Promise<keyof StudentFieldErrors | null> => {
    if (saving) return null;
    const invalid = validate();
    if (invalid) return invalid;
    setSaving(true);
    try {
      const { phone, name } = effectiveGuardianInfo();
      const trimmedEmail = guardianEmail.trim();
      const isEmailValid =
        trimmedEmail &&
        !trimmedEmail.startsWith("@") &&
        trimmedEmail.includes("@") &&
        !trimmedEmail.endsWith("@student.maxp.online");
      const finalGuardianEmail = isEmailValid
        ? trimmedEmail
        : generateGuardianDefaultEmail({ phone, name, code: form.code });

      const payload: any = {
        ...form,
        code: form.code ? form.code.trim() : "",
        firstName: form.firstName.trim(),
        lastName: form.lastName ? form.lastName.trim() : "",
        phone: form.phone ? form.phone.trim() : "",
        phone2: form.phone2 ? form.phone2.trim() : "",
        address: form.address ? form.address.trim() : "",
        gender: form.gender ? (String(form.gender).toUpperCase() === "FEMALE" ? "FEMALE" : "MALE") : "MALE",
        subjects: selectedSubjectIds,
        age: form.age !== "" && form.age !== undefined && form.age !== null ? Number(form.age) : undefined,
        branchId: form.branchId || undefined,
        autoGenerateCredentials: !!generatedCredentials,
        guardianEmail: finalGuardianEmail,
        ...(guardianPassword.trim() ? { guardianPassword: guardianPassword.trim() } : {}),
        ...(guardianPhone2.trim() ? { guardianPhone2: guardianPhone2.trim() } : {}),
      };
      if (isSelfGuardian) {
        payload.isSelfGuardian = true;
        payload.customerId = "";
        payload.guardianPhone2 = form.phone2 ? form.phone2.trim() : "";
      } else if (isManualGuardian && manualGuardian.name.trim()) {
        payload.guardianName = manualGuardian.name.trim();
        payload.guardianPhone = manualGuardian.phone.trim();
        payload.guardianPhone2 = manualGuardian.phone2 ? manualGuardian.phone2.trim() : "";
        payload.customerId = "";
      }
      await onSave(payload);
      return null;
    } catch (err: any) {
      toast.error(err?.message || (isEn ? "Failed to save student" : "فشل حفظ بيانات الطالب"));
      return null;
    } finally {
      setSaving(false);
    }
  };

  return {
    form, setForm, availableBranches, selectedCustomer, guardianMode, customerSearch, setCustomerSearch,
    manualGuardian, setManualGuardian, guardianPhone2, setGuardianPhone2, guardianEmail, setGuardianEmail,
    guardianPassword, setGuardianPassword, generatedCredentials, selectedSubjectIds, saving, errors, setErrors,
    ageLevelsData, isManualGuardian, hasAdditionalValues, clearCustomer, handleModeChange, handleSelectCustomer,
    handleSwitchToNewWithName, handleGenerateCredentials, handleCopyCredentials, toggleSubject, submit,
  };
}
