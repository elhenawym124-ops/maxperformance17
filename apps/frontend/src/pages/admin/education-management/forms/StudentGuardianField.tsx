import React, { useEffect, useRef, useState } from "react";
import { Search, User, X } from "lucide-react";
import { EducationSegments } from "../EducationSegments";
import type { Customer } from "../types";
import { ERROR_CLS, FIELD_CLS, LABEL_CLS } from "./fieldStyles";

export type GuardianMode = "EXISTING" | "NEW" | "SELF";

export interface SelectedGuardian {
  id: string;
  firstName: string;
  lastName?: string;
  phone?: string;
  phone2?: string;
}

export interface StudentGuardianErrors {
  guardianSearch?: string;
  guardianName?: string;
  guardianPhone?: string;
}

export interface StudentGuardianFieldProps {
  isEn: boolean;
  mode: GuardianMode;
  onModeChange: (mode: GuardianMode) => void;
  selectedCustomer: SelectedGuardian | null;
  guardianPhone2: string;
  onClearCustomer: () => void;
  customerSearch: string;
  onCustomerSearchChange: (q: string) => void;
  customerResults: Customer[];
  onSelectCustomer: (c: Customer) => void;
  onSwitchToNewWithName: (name: string) => void;
  manualGuardian: { name: string; phone: string; phone2: string };
  onManualGuardianChange: (next: { name: string; phone: string; phone2: string }) => void;
  studentPhone: string;
  errors: StudentGuardianErrors;
  searchInputRef: React.RefObject<HTMLInputElement>;
  guardianNameRef: React.RefObject<HTMLInputElement>;
  guardianPhoneRef: React.RefObject<HTMLInputElement>;
}

export const StudentGuardianField: React.FC<StudentGuardianFieldProps> = ({
  isEn,
  mode,
  onModeChange,
  selectedCustomer,
  guardianPhone2,
  onClearCustomer,
  customerSearch,
  onCustomerSearchChange,
  customerResults,
  onSelectCustomer,
  onSwitchToNewWithName,
  manualGuardian,
  onManualGuardianChange,
  studentPhone,
  errors,
  searchInputRef,
  guardianNameRef,
  guardianPhoneRef,
}) => {
  const [showResults, setShowResults] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowResults(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (selectedCustomer) {
    const secondPhone = selectedCustomer.phone2 || guardianPhone2;
    return (
      <div className="space-y-1.5">
        <span className={LABEL_CLS}>
          {isEn ? "Guardian *" : "ولي الأمر *"}
        </span>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">
                {selectedCustomer.firstName} {selectedCustomer.lastName || ""}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {selectedCustomer.phone ? (
                  <span className="font-mono tabular-nums" dir="ltr">
                    {selectedCustomer.phone}
                  </span>
                ) : null}
                {secondPhone ? (
                  <span className="font-mono text-primary tabular-nums" dir="ltr">
                    {secondPhone}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearCustomer}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-8"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? "Change" : "تغيير"}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2" ref={containerRef}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={LABEL_CLS}>
          {isEn ? "Guardian *" : "ولي الأمر *"}
        </span>
        <EducationSegments<GuardianMode>
          value={mode}
          onChange={(next) => {
            setShowResults(false);
            onModeChange(next);
          }}
          label={isEn ? "Guardian type" : "نوع ولي الأمر"}
          options={[
            { value: "EXISTING", label: isEn ? "Existing" : "موجود" },
            { value: "NEW", label: isEn ? "New" : "جديد" },
            { value: "SELF", label: isEn ? "The student" : "الطالب نفسه" },
          ]}
        />
      </div>

      {mode === "EXISTING" ? (
        <div className="relative">
          <label htmlFor="student-guardian-search" className="sr-only">
            {isEn ? "Search guardian" : "ابحث عن ولي أمر"}
          </label>
          <div className="relative">
            <input
              ref={searchInputRef}
              id="student-guardian-search"
              type="text"
              className={`${FIELD_CLS} ps-9 pe-9`}
              placeholder={
                isEn
                  ? "Search by name or phone..."
                  : "ابحث بالاسم أو الهاتف..."
              }
              value={customerSearch}
              onChange={(e) => {
                onCustomerSearchChange(e.target.value);
                setShowResults(true);
              }}
              onFocus={() => setShowResults(true)}
            />
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            {customerSearch ? (
              <button
                type="button"
                onClick={() => {
                  onCustomerSearchChange("");
                  setShowResults(false);
                }}
                aria-label={isEn ? "Clear search" : "مسح البحث"}
                className="absolute end-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {showResults && customerSearch.trim().length > 0 ? (
            <div className="absolute z-20 mt-1 max-h-52 w-full divide-y divide-border/70 overflow-y-auto rounded-lg border border-border/70 bg-card shadow-lg">
              {customerSearch.trim().length < 2 ? (
                <div className="px-3 py-2.5 text-center text-xs text-muted-foreground">
                  {isEn
                    ? "Type 2 or more characters..."
                    : "اكتب حرفين أو أكثر للبحث..."}
                </div>
              ) : customerResults.length > 0 ? (
                customerResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setShowResults(false);
                      onSelectCustomer(c);
                    }}
                    className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors hover:bg-muted/60"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-foreground">
                        {c.firstName} {c.lastName || ""}
                      </div>
                      {c.phone ? (
                        <div className="font-mono text-xs text-muted-foreground tabular-nums" dir="ltr">
                          {c.phone}
                          {c.phone2 ? ` / ${c.phone2}` : ""}
                        </div>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-xs font-medium text-primary">
                      {isEn ? "Select" : "اختيار"}
                    </span>
                  </button>
                ))
              ) : (
                <div className="space-y-1.5 px-3 py-3 text-center text-xs">
                  <p className="text-muted-foreground">
                    {isEn
                      ? `No guardian matching "${customerSearch}"`
                      : `لا يوجد ولي أمر مطابق للبحث "${customerSearch}"`}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowResults(false);
                      onSwitchToNewWithName(customerSearch.trim());
                    }}
                    className="inline-flex min-h-10 items-center justify-center font-semibold text-primary hover:underline sm:min-h-8"
                  >
                    {isEn
                      ? `Add "${customerSearch.trim()}" as new guardian`
                      : `إضافة "${customerSearch.trim()}" كولي أمر جديد`}
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {errors.guardianSearch ? (
            <p role="alert" className={ERROR_CLS}>
              {errors.guardianSearch}
            </p>
          ) : null}
        </div>
      ) : null}

      {mode === "NEW" ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="student-guardian-name" className={LABEL_CLS}>
              {isEn ? "Guardian name *" : "اسم ولي الأمر *"}
            </label>
            <input
              ref={guardianNameRef}
              id="student-guardian-name"
              type="text"
              className={FIELD_CLS}
              value={manualGuardian.name}
              onChange={(e) =>
                onManualGuardianChange({ ...manualGuardian, name: e.target.value })
              }
            />
            {errors.guardianName ? (
              <p role="alert" className={ERROR_CLS}>
                {errors.guardianName}
              </p>
            ) : null}
          </div>
          <div className="space-y-1">
            <label htmlFor="student-guardian-phone" className={LABEL_CLS}>
              {isEn ? "Guardian phone *" : "هاتف ولي الأمر *"}
            </label>
            <input
              ref={guardianPhoneRef}
              id="student-guardian-phone"
              type="tel"
              dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`}
              placeholder="01012345678"
              value={manualGuardian.phone}
              onChange={(e) =>
                onManualGuardianChange({ ...manualGuardian, phone: e.target.value })
              }
            />
            {errors.guardianPhone ? (
              <p role="alert" className={ERROR_CLS}>
                {errors.guardianPhone}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {mode === "SELF" ? (
        <p
          className={`text-xs ${
            studentPhone.trim() ? "text-muted-foreground" : "text-warning"
          }`}
        >
          {studentPhone.trim()
            ? isEn
              ? "Uses the student's phone number above."
              : "سيتم استخدام هاتف الطالب المسجل بالأعلى."
            : isEn
            ? "Enter the student's phone number above first."
            : "أدخل هاتف الطالب بالأعلى أولاً."}
        </p>
      ) : null}
    </div>
  );
};
