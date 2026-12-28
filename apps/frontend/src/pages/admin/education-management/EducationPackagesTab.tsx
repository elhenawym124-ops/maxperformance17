import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Pencil, Trash2, Calendar, User, Users } from "lucide-react";
import type { EducationPackage, EducationSubject } from "./types";
import { PackageModal } from "./PackageModal";
import { EducationPageHeader } from "./EducationPageHeader";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "./EducationFilterBar";
import { EducationSegments } from "./EducationSegments";

export interface EducationPackagesTabProps {
  packages: EducationPackage[];
  subjects: EducationSubject[];
  enableSubjects?: boolean;
  packageSubjectFilter: string;
  setPackageSubjectFilter: (f: string) => void;
  packageModal: Partial<EducationPackage> | null | undefined;
  setPackageModal: (p: Partial<EducationPackage> | null | undefined) => void;
  handleSavePackage: (d: Partial<EducationPackage>) => Promise<void>;
  handleTogglePackage: (id: string, current: boolean) => Promise<void>;
  handleDeletePackage: (id: string) => Promise<void>;
}

export const EducationPackagesTab: React.FC<EducationPackagesTabProps> = ({
  packages,
  subjects,
  enableSubjects = false,
  packageSubjectFilter,
  setPackageSubjectFilter,
  packageModal,
  setPackageModal,
  handleSavePackage,
  handleTogglePackage,
  handleDeletePackage,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [typeFilter, setTypeFilter] = useState<"ALL" | "GROUP" | "PRIVATE">("ALL");

  const privateCount = packages.filter((p) => p.packageType === "PRIVATE").length;
  const groupCount = packages.filter((p) => p.packageType !== "PRIVATE").length;

  const filtered = packages.filter((p) => {
    if (enableSubjects && packageSubjectFilter && p.subjectId !== packageSubjectFilter) return false;
    if (typeFilter === "PRIVATE" && p.packageType !== "PRIVATE") return false;
    if (typeFilter === "GROUP" && p.packageType === "PRIVATE") return false;
    return true;
  });

  const hasFilters = Boolean(typeFilter !== "ALL" || (enableSubjects && packageSubjectFilter));

  const segments = (
    <EducationSegments<"ALL" | "PRIVATE" | "GROUP">
      label={isEn ? "Package type" : "نوع الباقة"}
      value={typeFilter}
      onChange={setTypeFilter}
      options={[
        { value: "ALL", label: isEn ? "All" : "الكل", count: packages.length },
        { value: "PRIVATE", label: isEn ? "Private" : "فردي", count: privateCount },
        { value: "GROUP", label: isEn ? "Groups" : "مجموعات", count: groupCount },
      ]}
    />
  );

  return (
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
      <EducationPageHeader
        tab="packages"
        actions={
          <button
            type="button"
            onClick={() => setPackageModal({})}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("education.packages.addPackage", isEn ? "Add package" : "إضافة باقة")}
          </button>
        }
      />

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        {enableSubjects ? (
          <EducationFilterBar
            activeCount={packageSubjectFilter ? 1 : 0}
            onReset={() => setPackageSubjectFilter("")}
            trailing={segments}
          >
            <select
              className={EDUCATION_FILTER_FIELD}
              value={packageSubjectFilter}
              onChange={(e) => setPackageSubjectFilter(e.target.value)}
              aria-label={t("education.packages.subject", isEn ? "Subject" : "المادة") ?? undefined}
            >
              <option value="">{t("education.packages.allSubjects", isEn ? "All subjects" : "كل المواد")}</option>
              {subjects
                .filter((s) => s.isActive)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </EducationFilterBar>
        ) : (
          <div className="p-2.5 sm:p-3">{segments}</div>
        )}

        <div className="border-t border-border/70">
          {filtered.length === 0 ? (
            <div className="space-y-3 px-4 py-10 text-center">
              <p className="text-xs text-muted-foreground">
                {hasFilters
                  ? isEn
                    ? "No matching packages"
                    : "لا توجد باقات مطابقة"
                  : t("education.packages.empty", isEn ? "No packages yet" : "لا توجد باقات مسجلة")}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter("ALL");
                    setPackageSubjectFilter("");
                  }}
                  className="inline-flex h-10 items-center rounded-lg border border-border/70 px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:h-9"
                >
                  {isEn ? "Clear filters" : "مسح الفلاتر"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPackageModal({})}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t("education.packages.addPackage", isEn ? "Add package" : "إضافة باقة")}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 [&>*]:border-border/70 [&>*+*]:border-t lg:grid-cols-2 lg:[&>*:nth-child(2)]:border-t-0 lg:[&>*:nth-child(even)]:border-s">
              {filtered.map((p) => (
                <div
                  key={p.id}
                  className={`space-y-2.5 p-3 transition-colors hover:bg-muted/20 sm:px-4 sm:py-3.5 ${
                    !p.isActive ? "bg-muted/20 opacity-65" : ""
                  }`}
                >
                  <div className="flex flex-col justify-between gap-2.5 lg:flex-row lg:items-start">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-foreground">{p.name}</h3>
                        {p.packageType === "PRIVATE" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                            <User className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>{isEn ? "Private" : "فردي"}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                            <Users className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>{isEn ? "Groups" : "مجموعات"}</span>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            p.isActive
                              ? "border-success/20 bg-success/10 text-success"
                              : "border-destructive/20 bg-destructive/10 text-destructive"
                          }`}
                        >
                          {p.isActive
                            ? t("education.statuses.ACTIVE", isEn ? "Active" : "نشط")
                            : t("education.statuses.INACTIVE", isEn ? "Inactive" : "معطل")}
                        </span>
                      </div>

                      {enableSubjects && p.subject?.name ? (
                        <p className="text-xs text-muted-foreground">{p.subject.name}</p>
                      ) : null}

                      <div className="flex flex-wrap gap-1.5 text-xs">
                        <span className="rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 font-medium tabular-nums text-primary">
                          {t("education.packages.hours", {
                            count: p.hoursCount,
                            defaultValue: isEn ? `${p.hoursCount} hours` : `${p.hoursCount} ساعة`,
                          })}
                        </span>
                        <span className="rounded-md bg-muted/60 px-2 py-0.5 tabular-nums text-muted-foreground">
                          {t("education.packages.duration", {
                            count: p.sessionDuration,
                            defaultValue: isEn ? `${p.sessionDuration} min/session` : `${p.sessionDuration} دقيقة/حصة`,
                          })}
                        </span>
                        <span className="rounded-md border border-success/20 bg-success/10 px-2 py-0.5 font-semibold tabular-nums text-success">
                          {t("education.packages.priceWithCurrency", {
                            price: p.price,
                            defaultValue: isEn ? `${p.price} EGP` : `${p.price} ج.م`,
                          })}
                        </span>
                      </div>

                      {p.scheduleSlots && p.scheduleSlots.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Calendar className="h-3 w-3 text-primary" aria-hidden="true" />
                            <span>{isEn ? "Schedule:" : "المواعيد:"}</span>
                          </span>
                          {p.scheduleSlots.map((slot, sIdx) => (
                            <span key={sIdx} className="inline-flex items-center gap-1">
                              <span className="font-medium text-foreground">{slot.dayOfWeek}</span>
                              <span className="font-mono text-[10px] tabular-nums">
                                {slot.startTime} - {slot.endTime}
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {p.description ? (
                        <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPackageModal(p)}
                        className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-border/70 bg-muted/60 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-8"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("education.actions.edit", isEn ? "Edit" : "تعديل")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePackage(p.id, p.isActive)}
                        className={`inline-flex h-10 items-center rounded-lg px-3 text-xs font-medium transition-colors sm:h-8 ${
                          p.isActive
                            ? "bg-destructive/10 text-destructive hover:bg-destructive/20"
                            : "bg-success/10 text-success hover:bg-success/20"
                        }`}
                      >
                        {p.isActive
                          ? t("education.actions.deactivate", isEn ? "Deactivate" : "تعطيل")
                          : t("education.actions.activate", isEn ? "Activate" : "تفعيل")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePackage(p.id)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-destructive transition-colors hover:bg-destructive/10 sm:h-8 sm:w-8"
                        aria-label={t("education.packages.deletePackage", isEn ? "Delete package" : "حذف الباقة") ?? undefined}
                        title={t("education.packages.deletePackage", isEn ? "Delete package" : "حذف الباقة") ?? undefined}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {packageModal !== undefined ? (
        <PackageModal
          pkg={packageModal}
          subjects={subjects}
          enableSubjects={enableSubjects}
          onClose={() => setPackageModal(undefined)}
          onSave={handleSavePackage}
        />
      ) : null}
    </div>
  );
};
