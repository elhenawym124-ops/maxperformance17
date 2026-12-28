import React from "react";
import { useTranslation } from "react-i18next";
import { Plus, Pencil, Check, Trash2 } from "lucide-react";
import type { EducationSubject } from "./types";
import { CELL_CLS } from "./types";
import { SubjectModal } from "./SubjectModal";
import { EducationPageHeader } from "./EducationPageHeader";
import { EducationFilterBar } from "./EducationFilterBar";

export interface EducationSubjectsTabProps {
  subjects: EducationSubject[];
  subjectSearch: string;
  setSubjectSearch: (q: string) => void;
  subjectModal: Partial<EducationSubject> | null | undefined;
  setSubjectModal: (s: Partial<EducationSubject> | null | undefined) => void;
  handleSaveSubject: (d: Partial<EducationSubject>) => Promise<void>;
  handleToggleSubject: (id: string, current: boolean) => Promise<void>;
  handleDeleteSubject: (id: string) => Promise<void>;
}

export const EducationSubjectsTab: React.FC<EducationSubjectsTabProps> = ({
  subjects,
  subjectSearch,
  setSubjectSearch,
  subjectModal,
  setSubjectModal,
  handleSaveSubject,
  handleToggleSubject,
  handleDeleteSubject,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const q = subjectSearch.toLowerCase().trim();
  const filtered = subjects.filter(
    (s) => !q || (s.name || "").toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
      <EducationPageHeader
        tab="subjects"
        count={subjects.length}
        actions={
          <button
            type="button"
            onClick={() => setSubjectModal({})}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("education.subjects.addSubject", isEn ? "Add subject" : "إضافة مادة")}
          </button>
        }
      />

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationFilterBar
          search={{
            value: subjectSearch,
            onChange: setSubjectSearch,
            placeholder: t("education.subjects.search", isEn ? "Search subjects..." : "بحث في المواد..."),
          }}
        />

        {filtered.length === 0 ? (
          <div className="space-y-3 border-t border-border/70 px-4 py-10 text-center">
            <p className="text-xs text-muted-foreground">
              {q
                ? isEn
                  ? "No matching subjects"
                  : "لا توجد مواد مطابقة"
                : t("education.subjects.empty", isEn ? "No subjects yet" : "لا توجد مواد مسجلة")}
            </p>
            {q ? (
              <button
                type="button"
                onClick={() => setSubjectSearch("")}
                className="inline-flex h-10 items-center rounded-lg border border-border/70 px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:h-9"
              >
                {isEn ? "Clear search" : "مسح البحث"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSubjectModal({})}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("education.subjects.addSubject", isEn ? "Add subject" : "إضافة مادة")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="divide-y divide-border/70 border-t border-border/70 sm:hidden">
              {filtered.map((s) => (
                <div
                  key={s.id}
                  className={`space-y-2 p-3 ${!s.isActive ? "bg-muted/20 opacity-65" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-foreground">{s.name}</div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        s.isActive
                          ? "border-success/20 bg-success/10 text-success"
                          : "border-destructive/20 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {s.isActive
                        ? t("education.subjects.active", isEn ? "Active" : "نشط")
                        : t("education.subjects.inactive", isEn ? "Inactive" : "معطل")}
                    </span>
                  </div>
                  {s.description ? (
                    <p className="line-clamp-2 text-xs text-muted-foreground">{s.description}</p>
                  ) : null}
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      {t("education.subjects.price", isEn ? "Price:" : "السعر:")}
                    </span>
                    <span className="font-semibold tabular-nums text-success">
                      {typeof s.price === "number" && s.price > 0
                        ? t("education.subjects.priceWithCurrency", {
                            price: s.price.toLocaleString(),
                            defaultValue: isEn ? `${s.price.toLocaleString()} EGP` : `${s.price.toLocaleString()} ج.م`,
                          })
                        : isEn
                        ? "0 EGP"
                        : "0 ج.م"}
                    </span>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setSubjectModal(s)}
                      className="inline-flex h-10 items-center gap-1 rounded-lg border border-border/70 px-3 text-xs text-foreground transition-colors hover:bg-muted"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("education.actions.edit", isEn ? "Edit" : "تعديل")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSubject(s.id, s.isActive)}
                      className={`inline-flex h-10 items-center gap-1 rounded-lg border px-3 text-xs transition-colors ${
                        s.isActive
                          ? "border-destructive/20 text-destructive hover:bg-destructive/10"
                          : "border-success/20 text-success hover:bg-success/10"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {s.isActive
                        ? t("education.actions.deactivate", isEn ? "Deactivate" : "تعطيل")
                        : t("education.actions.activate", isEn ? "Activate" : "تفعيل")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubject(s.id)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-destructive transition-colors hover:bg-destructive/10"
                      aria-label={t("education.actions.delete", isEn ? "Delete" : "حذف") ?? undefined}
                      title={t("education.actions.delete", isEn ? "Delete" : "حذف") ?? undefined}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto border-t border-border/70 sm:block">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/40 text-xs text-muted-foreground">
                    {[
                      t("education.subjects.name", isEn ? "Name" : "الاسم"),
                      t("education.subjects.description", isEn ? "Description" : "الوصف"),
                      t("education.subjects.price", isEn ? "Price" : "السعر"),
                      t("education.subjects.status", isEn ? "Status" : "الحالة"),
                      "",
                    ].map((h, i) => (
                      <th key={i} className="px-4 py-3 text-start font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map((s) => (
                    <tr key={s.id} className="transition-colors hover:bg-muted/20">
                      <td className={`${CELL_CLS} font-medium text-foreground`}>{s.name}</td>
                      <td className={`${CELL_CLS} text-muted-foreground`}>{s.description || "…"}</td>
                      <td className={`${CELL_CLS} tabular-nums text-foreground`}>
                        {typeof s.price === "number" && s.price > 0 ? (
                          <span className="font-semibold text-success">
                            {t("education.subjects.priceWithCurrency", {
                              price: s.price.toLocaleString(),
                              defaultValue: isEn
                                ? `${s.price.toLocaleString()} EGP`
                                : `${s.price.toLocaleString()} ج.م`,
                            })}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">{isEn ? "0 EGP" : "0 ج.م"}</span>
                        )}
                      </td>
                      <td className={CELL_CLS}>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            s.isActive
                              ? "border-success/20 bg-success/10 text-success"
                              : "border-destructive/20 bg-destructive/10 text-destructive"
                          }`}
                        >
                          {s.isActive
                            ? t("education.subjects.active", isEn ? "Active" : "نشط")
                            : t("education.subjects.inactive", isEn ? "Inactive" : "معطل")}
                        </span>
                      </td>
                      <td className={CELL_CLS}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setSubjectModal(s)}
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            aria-label={t("education.actions.edit", isEn ? "Edit" : "تعديل") ?? undefined}
                            title={t("education.actions.edit", isEn ? "Edit" : "تعديل") ?? undefined}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSubject(s.id, s.isActive)}
                            className={`rounded-md p-1.5 transition-colors ${
                              s.isActive
                                ? "text-destructive hover:bg-destructive/10"
                                : "text-success hover:bg-success/10"
                            }`}
                            aria-label={
                              (s.isActive
                                ? t("education.actions.deactivate", isEn ? "Deactivate" : "تعطيل")
                                : t("education.actions.activate", isEn ? "Activate" : "تفعيل")) ?? undefined
                            }
                            title={
                              (s.isActive
                                ? t("education.actions.deactivate", isEn ? "Deactivate" : "تعطيل")
                                : t("education.actions.activate", isEn ? "Activate" : "تفعيل")) ?? undefined
                            }
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubject(s.id)}
                            className="rounded-md p-1.5 text-destructive transition-colors hover:bg-destructive/10"
                            aria-label={t("education.actions.delete", isEn ? "Delete" : "حذف") ?? undefined}
                            title={t("education.actions.delete", isEn ? "Delete" : "حذف") ?? undefined}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {subjectModal !== undefined ? (
        <SubjectModal
          subject={subjectModal}
          onClose={() => setSubjectModal(undefined)}
          onSave={handleSaveSubject}
        />
      ) : null}
    </div>
  );
};
