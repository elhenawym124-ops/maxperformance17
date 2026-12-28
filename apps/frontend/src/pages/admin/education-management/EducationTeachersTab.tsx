import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  Phone,
  BookOpen,
  Power,
  Copy,
  Check,
  MessageCircle,
  Users,
  Sparkles,
  Filter,
  X,
} from "lucide-react";
import type { EducationTeacher, EducationSubject } from "./types";
import { TeacherModal } from "./TeacherModal";
import { EducationPageHeader } from "./EducationPageHeader";

export interface EducationTeachersTabProps {
  teachers: EducationTeacher[];
  subjects: EducationSubject[];
  enableSubjects?: boolean;
  teacherSearch: string;
  setTeacherSearch: (q: string) => void;
  teacherModal: Partial<EducationTeacher> | null | undefined;
  setTeacherModal: (t: Partial<EducationTeacher> | null | undefined) => void;
  handleSaveTeacher: (d: Partial<EducationTeacher>) => Promise<void>;
  handleToggleTeacher: (id: string, current: boolean) => Promise<void>;
  handleDeleteTeacher: (id: string) => Promise<void>;
}

export const EducationTeachersTab: React.FC<EducationTeachersTabProps> = ({
  teachers = [],
  subjects = [],
  enableSubjects = false,
  teacherSearch,
  setTeacherSearch,
  teacherModal,
  setTeacherModal,
  handleSaveTeacher,
  handleToggleTeacher,
  handleDeleteTeacher,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const q = teacherSearch.toLowerCase().trim();

  const filtered = teachers.filter((t) => {
    const matchesSearch =
      !q ||
      (t.name || "").toLowerCase().includes(q) ||
      (t.phone || "").toLowerCase().includes(q) ||
      (t.email || "").toLowerCase().includes(q) ||
      (t.qualifications || "").toLowerCase().includes(q) ||
      (t.subjectRates || []).some((sr) =>
        (sr.subject?.name || "").toLowerCase().includes(q)
      );

    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "active"
        ? t.isActive
        : !t.isActive;

    const matchesSubject =
      subjectFilter === "all"
        ? true
        : (t.subjectRates || []).some((sr) => sr.subjectId === subjectFilter);

    return matchesSearch && matchesStatus && matchesSubject;
  });

  const totalCount = teachers.length;
  const activeCount = teachers.filter((t) => t.isActive).length;
  const inactiveCount = totalCount - activeCount;
  const withRatesCount = teachers.filter(
    (t) => t.subjectRates && t.subjectRates.length > 0
  ).length;

  const getInitials = (name: string) => {
    if (!name) return isEn ? "I" : "م";
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const handleCopyPhone = (id: string, phone: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!navigator?.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(phone)
      .then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 1800);
      })
      .catch(() => {});
  };

  const cleanPhoneForWhatsApp = (phone?: string) => {
    if (!phone) return "";
    let p = phone.replace(/[^\d+]/g, "");
    if (p.startsWith("00")) p = p.slice(2);
    else if (p.startsWith("0")) p = "20" + p.slice(1);
    else if (!p.startsWith("+") && !p.startsWith("20") && p.length === 10) {
      p = "20" + p;
    }
    return p.replace(/^\+/, "");
  };

  return (
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
      <EducationPageHeader
        title={isEn ? "Teachers" : "المدرسين"}
        count={totalCount}
        actions={
          <button
            type="button"
            onClick={() => setTeacherModal({})}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-transform"
          >
            <Plus className="h-3.5 w-3.5" />
            {isEn ? "Add Teacher" : "إضافة مدرس"}
          </button>
        }
      />

      <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <div className="grid grid-cols-2 divide-border/70 border-b border-border/70 sm:grid-cols-4 sm:divide-x sm:rtl:divide-x-reverse">
          {[
            { key: "total", label: isEn ? "Total" : "الإجمالي", value: totalCount, tone: "text-foreground" },
            { key: "active", label: isEn ? "Active" : "نشط", value: activeCount, tone: "text-foreground" },
            { key: "inactive", label: isEn ? "Inactive" : "معطل", value: inactiveCount, tone: inactiveCount > 0 ? "text-destructive" : "text-foreground" },
            {
              key: "rates",
              label: isEn ? "Without rates" : "من غير أسعار",
              value: totalCount - withRatesCount,
              tone: totalCount - withRatesCount > 0 ? "text-warning" : "text-foreground",
            },
          ].map((c, i) => (
            <div
              key={c.key}
              className={`min-w-0 px-3 py-3 sm:px-4 ${i % 2 === 1 ? "border-s border-border/70 sm:border-s-0" : ""} ${i < 2 ? "border-b border-border/70 sm:border-b-0" : ""}`}
            >
              <div className="truncate text-[11px] text-muted-foreground">{c.label}</div>
              <div className={`mt-1 font-mono text-base font-bold tabular-nums sm:text-lg ${c.tone}`}>{c.value}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2 px-3 py-2.5 sm:px-4 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              className="w-full rounded-lg border border-input bg-background py-2 ps-9 pe-8 text-xs text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder={isEn ? "Search by name, phone or subject…" : "بحث بالاسم أو الموبايل أو المادة…"}
              value={teacherSearch}
              onChange={(e) => setTeacherSearch(e.target.value)}
            />
            {teacherSearch && (
              <button
                type="button"
                onClick={() => setTeacherSearch("")}
                className="absolute end-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                aria-label={isEn ? "Clear search" : "مسح البحث"}
                title={isEn ? "Clear search" : "مسح البحث"}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="inline-flex shrink-0 items-center rounded-lg border border-border/60 bg-muted/60 p-0.5 text-xs">
              {([
                { key: "all" as const, label: isEn ? "All" : "الكل", count: totalCount },
                { key: "active" as const, label: isEn ? "Active" : "النشطين", count: activeCount },
                { key: "inactive" as const, label: isEn ? "Inactive" : "المعطلين", count: inactiveCount },
              ]).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  aria-pressed={statusFilter === f.key}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-all ${
                    statusFilter === f.key
                      ? "bg-background font-semibold text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f.label} <span className="font-mono tabular-nums">{f.count}</span>
                </button>
              ))}
            </div>

            {enableSubjects && subjects && subjects.length > 0 && (
              <div className="relative shrink-0">
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="cursor-pointer appearance-none rounded-lg border border-input bg-background py-1.5 ps-3 pe-8 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="all">{isEn ? "All Subjects" : "جميع المواد"}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <Filter className="pointer-events-none absolute end-2.5 top-2.5 h-3 w-3 text-muted-foreground" />
              </div>
            )}

            {(teacherSearch || statusFilter !== "all" || subjectFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setTeacherSearch("");
                  setStatusFilter("all");
                  setSubjectFilter("all");
                }}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-primary hover:underline"
              >
                <X className="h-3 w-3" />
                {isEn ? `Clear (${filtered.length}/${totalCount})` : `مسح التصفية (${filtered.length}/${totalCount})`}
              </button>
            )}
          </div>
        </div>

      <div className="divide-y divide-border/70 border-t border-border/70">
        {filtered.map((t) => {
          const displayName = t.name || (isEn ? "Unnamed Teacher" : "مدرس بدون اسم");
          const waPhone = cleanPhoneForWhatsApp(t.phone);
          const hasRates = t.subjectRates && t.subjectRates.length > 0;

          return (
            <div
              key={t.id}
              className={`px-3 py-3 sm:px-4 hover:bg-muted/20 transition-colors ${
                !t.isActive ? "opacity-65 bg-muted/20" : ""
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Section 1: Teacher Identity & Details */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {/* Avatar / Initials with Status Dot */}
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-xs">
                      {getInitials(displayName)}
                    </div>
                    <span
                      className={`absolute -bottom-0.5 -left-0.5 w-3 h-3 rounded-full border-2 border-card ${
                        t.isActive ? "bg-success" : "bg-destructive"
                      }`}
                      title={t.isActive ? (isEn ? "Active" : "نشط") : (isEn ? "Inactive" : "معطل")}
                    />
                  </div>

                  {/* Name, Phone, and Qualifications */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        to={`/admin/education/teacher/${t.id}`}
                        className="font-bold text-sm text-foreground hover:text-primary transition-colors truncate"
                      >
                        {displayName}
                      </Link>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          t.isActive
                            ? "bg-success/10 text-success dark:text-success border-success/20"
                            : "bg-destructive/10 text-destructive dark:text-destructive border-destructive/20"
                        }`}
                      >
                        {t.isActive
                          ? (isEn ? "Active" : "نشط")
                          : (isEn ? "Inactive" : "معطل")}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
                      {t.phone ? (
                        <div className="flex items-center gap-1 font-mono tabular-nums">
                          <Phone className="w-3 h-3 text-muted-foreground shrink-0" />
                          <a
                            href={`tel:${t.phone}`}
                            className="hover:text-primary transition-colors hover:underline"
                            dir="ltr"
                          >
                            {t.phone}
                          </a>
                          <button
                            type="button"
                            onClick={(e) => handleCopyPhone(t.id, t.phone!, e)}
                            className="p-0.5 text-muted-foreground hover:text-foreground rounded transition-colors"
                            aria-label={isEn ? "Copy phone" : "نسخ الرقم"} title={isEn ? "Copy phone" : "نسخ الرقم"}
                          >
                            {copiedId === t.id ? (
                              <Check className="w-3 h-3 text-success" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/70">
                          {isEn ? "No phone" : "بدون هاتف"}
                        </span>
                      )}

                      {t.qualifications && (
                        <span className={`text-[11px] text-muted-foreground truncate max-w-[200px] ${isEn ? "border-l ps-2" : "border-r pe-2"} border-border/60`}>
                          {t.qualifications}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Section 2: Subjects & Hourly Rates */}
                {enableSubjects && (
                  <div className="lg:w-1/3 flex flex-wrap items-center gap-1.5 min-w-0">
                    {hasRates ? (
                      t.subjectRates!.map((sr) => (
                        <span
                          key={sr.id}
                          className="inline-flex items-center gap-1 text-[11px] bg-primary/10 text-primary dark:text-primary border border-primary/20 px-2 py-0.5 rounded-md font-mono tabular-nums"
                        >
                          <BookOpen className="w-2.5 h-2.5 text-primary shrink-0" />
                          <span className="font-sans font-medium">
                            {sr.subject?.name || (isEn ? "Subject" : "مادة")}:
                          </span>
                          <span>{sr.hourlyRate} {isEn ? "EGP/h" : "ج.م/س"}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-muted-foreground/70 italic flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-muted-foreground/50" />
                        {isEn ? "No rates specified" : "لا توجد أسعار محددة"}
                      </span>
                    )}
                  </div>
                )}

                {/* Section 3: Compact Action Buttons */}
                <div className="flex items-center gap-1.5 shrink-0 self-end lg:self-center border-t lg:border-t-0 border-border/50 pt-2 lg:pt-0 w-full lg:w-auto justify-end">
                  {/* WhatsApp Quick Action if valid phone exists */}
                  {waPhone && (
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-success hover:text-success bg-success/10 hover:bg-success/20 rounded-lg transition-colors"
                      title={isEn ? "Message on WhatsApp" : "مراسلة واتساب"}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                  )}

                  {/* View Details Profile */}
                  <Link
                    to={`/admin/education/teacher/${t.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-muted/70 hover:bg-muted text-foreground text-xs rounded-lg transition-colors font-medium border border-border/60"
                    title={isEn ? "View profile details" : "عرض الملف والتفاصيل"}
                  >
                    <Eye className="w-3.5 h-3.5 text-primary" />
                    <span>{isEn ? "View" : "عرض"}</span>
                  </Link>

                  {/* Edit */}
                  <button
                    type="button"
                    onClick={() => setTeacherModal(t)}
                    className="p-1.5 text-muted-foreground hover:text-foreground bg-muted/60 hover:bg-muted rounded-lg transition-colors border border-border/60"
                    aria-label={isEn ? "Edit Details" : "تعديل البيانات"} title={isEn ? "Edit Details" : "تعديل البيانات"}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {/* Toggle Active / Inactive */}
                  <button
                    type="button"
                    onClick={() => handleToggleTeacher(t.id, t.isActive)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg transition-colors font-medium ${
                      t.isActive
                        ? "bg-destructive/10 text-destructive hover:bg-destructive/20"
                        : "bg-success/10 text-success hover:bg-success/20"
                    }`}
                    aria-label={t.isActive ? (isEn ? "Deactivate Teacher" : "تعطيل المدرس") : (isEn ? "Activate Teacher" : "تفعيل المدرس")} title={t.isActive ? (isEn ? "Deactivate Teacher" : "تعطيل المدرس") : (isEn ? "Activate Teacher" : "تفعيل المدرس")}
                  >
                    <Power className="w-3 h-3" />
                    <span>{t.isActive ? (isEn ? "Deactivate" : "تعطيل") : (isEn ? "Activate" : "تفعيل")}</span>
                  </button>

                  {/* Delete */}
                  <button
                    type="button"
                    onClick={() => handleDeleteTeacher(t.id)}
                    className="p-1.5 text-destructive dark:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                    aria-label={isEn ? "Delete Teacher" : "حذف المدرس"} title={isEn ? "Delete Teacher" : "حذف المدرس"}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Empty State */}
        {filtered.length === 0 && (
          <div className="p-8 sm:p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold text-sm text-foreground">
                {teacherSearch || statusFilter !== "all" || subjectFilter !== "all"
                  ? isEn
                    ? "No teachers match your search"
                    : "لا يوجد مدرسين مطابقين لمعايير البحث"
                  : isEn
                  ? "No registered teachers yet"
                  : "لا يوجد مدرسين مسجلين حتى الآن"}
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {teacherSearch || statusFilter !== "all" || subjectFilter !== "all"
                  ? isEn
                    ? "Try clearing your filters or searching with different keywords."
                    : "جرّب تغيير كلمات البحث أو إلغاء التصفية لإظهار كافة النتائج."
                  : isEn
                  ? "Click the button below to add your first teacher."
                  : "اضغط على الزر أدناه لإضافة أول مدرس في النظام التعليمي."}
              </p>
            </div>
            {teacherSearch || statusFilter !== "all" || subjectFilter !== "all" ? (
              <button
                type="button"
                onClick={() => {
                  setTeacherSearch("");
                  setStatusFilter("all");
                  setSubjectFilter("all");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs rounded-lg transition-colors font-medium"
              >
                <X className="w-3.5 h-3.5" />
                {isEn ? "Reset filters" : "إلغاء التصفية"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTeacherModal({})}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {isEn ? "Add Teacher" : "إضافة مدرس"}
              </button>
            )}
          </div>
        )}
      </div>
      </section>

      {teacherModal !== null && teacherModal !== undefined && (
        <TeacherModal
          teacher={teacherModal}
          subjects={subjects}
          enableSubjects={enableSubjects}
          onClose={() => setTeacherModal(undefined)}
          onSave={handleSaveTeacher}
        />
      )}
    </div>
  );
};
