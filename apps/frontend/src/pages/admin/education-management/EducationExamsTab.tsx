import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Award,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  certificatePdfUrl,
  closeExamApi,
  createExamApi,
  deleteCertificateApi,
  deleteExamApi,
  fetchCertificatesApi,
  fetchExamDetailApi,
  fetchExamsApi,
  issueCertificateApi,
  publishExamApi,
  saveExamResultsApi,
} from "./api";
import { EducationPageHeader } from "./EducationPageHeader";
import { EducationStatStrip } from "./EducationStatStrip";
import { EducationSegments } from "./EducationSegments";

type ExamRow = {
  id: string;
  title: string;
  type: string;
  maxScore: number;
  status: string;
  scheduledAt?: string | null;
  resultsCount?: number;
};

type StudentRow = {
  studentId: string;
  studentName: string;
  code?: string | null;
  score: number | null;
  maxScore: number;
  grade?: string | null;
  certificateId?: string | null;
  certificateSerial?: string | null;
};

const statusLabel = (status: string, isEn: boolean) => {
  switch (status) {
    case "DRAFT":
      return isEn ? "Draft" : "مسودة";
    case "PUBLISHED":
      return isEn ? "Published" : "منشور";
    case "CLOSED":
      return isEn ? "Closed" : "مغلق";
    default:
      return status;
  }
};

const typeLabel = (type: string, isEn: boolean) => {
  switch (type) {
    case "QUIZ":
      return isEn ? "Quiz" : "اختبار قصير";
    case "EXAM":
      return isEn ? "Exam" : "امتحان";
    case "ASSESSMENT":
      return isEn ? "Assessment" : "تقييم";
    default:
      return type;
  }
};

const certTypeLabel = (type: string, isEn: boolean) => {
  switch (type) {
    case "LEVEL":
      return isEn ? "Level completion" : "إتمام مستوى";
    case "COURSE":
      return isEn ? "Program completion" : "إتمام برنامج";
    case "ACHIEVEMENT":
      return isEn ? "Achievement" : "شهادة تقدير";
    default:
      return type;
  }
};

const formatDate = (value?: string | null) => {
  if (!value) return "…";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "…";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export function EducationExamsTab() {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [section, setSection] = useState<"exams" | "certificates">("exams");
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", type: "QUIZ", maxScore: 100, scheduledAt: "" });
  const [activeExam, setActiveExam] = useState<{ exam: ExamRow; students: StudentRow[] } | null>(null);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [savingScores, setSavingScores] = useState(false);
  const [issueFor, setIssueFor] = useState<{ studentId: string; studentName: string; examId: string; title: string } | null>(null);
  const [issueType, setIssueType] = useState("ACHIEVEMENT");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (section === "exams") {
        const data = await fetchExamsApi({ limit: 50 });
        setExams(data.exams);
      } else {
        const data = await fetchCertificatesApi({ limit: 50 });
        setCertificates(data.certificates);
      }
    } catch (err: any) {
      setError(err.message || (isEn ? "Failed to load" : "فشل التحميل"));
    } finally {
      setLoading(false);
    }
  }, [section, isEn]);

  useEffect(() => {
    load();
  }, [load]);

  const openExam = async (exam: ExamRow) => {
    try {
      const detail = await fetchExamDetailApi(exam.id);
      setActiveExam({ exam: detail.exam, students: detail.students || [] });
      const next: Record<string, string> = {};
      (detail.students || []).forEach((student: StudentRow) => {
        next[student.studentId] = student.score === null || student.score === undefined ? "" : String(student.score);
      });
      setScores(next);
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to load exam" : "فشل جلب الامتحان"));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error(isEn ? "Title is required" : "عنوان الامتحان مطلوب");
      return;
    }
    setCreating(true);
    try {
      await createExamApi({
        title: form.title.trim(),
        type: form.type,
        maxScore: Number(form.maxScore) || 100,
        scheduledAt: form.scheduledAt || null,
      });
      toast.success(isEn ? "Exam created" : "تم إنشاء الامتحان");
      setCreateOpen(false);
      setForm({ title: "", type: "QUIZ", maxScore: 100, scheduledAt: "" });
      load();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to create exam" : "فشل إنشاء الامتحان"));
    } finally {
      setCreating(false);
    }
  };

  const handleSaveScores = async () => {
    if (!activeExam) return;
    setSavingScores(true);
    try {
      const results = activeExam.students
        .filter((student) => scores[student.studentId] !== undefined && scores[student.studentId] !== "")
        .map((student) => ({ studentId: student.studentId, score: Number(scores[student.studentId]) }));
      await saveExamResultsApi(activeExam.exam.id, results);
      toast.success(isEn ? "Grades saved" : "تم حفظ الدرجات");
      await openExam(activeExam.exam);
      load();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to save grades" : "فشل حفظ الدرجات"));
    } finally {
      setSavingScores(false);
    }
  };

  const handlePublish = async () => {
    if (!activeExam) return;
    if (!window.confirm(isEn ? "Publish results and notify parents?" : "نشر النتائج وإشعار أولياء الأمور؟")) return;
    try {
      await publishExamApi(activeExam.exam.id);
      toast.success(isEn ? "Results published" : "تم نشر النتائج");
      await openExam(activeExam.exam);
      load();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to publish results" : "فشل نشر النتائج"));
    }
  };

  const handleClose = async () => {
    if (!activeExam) return;
    try {
      await closeExamApi(activeExam.exam.id);
      toast.success(isEn ? "Exam closed" : "تم إغلاق الامتحان");
      await openExam(activeExam.exam);
      load();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to close exam" : "فشل إغلاق الامتحان"));
    }
  };

  const handleDeleteExam = async (exam: ExamRow) => {
    if (!window.confirm(isEn ? `Delete "${exam.title}"?` : `حذف «${exam.title}»؟`)) return;
    try {
      await deleteExamApi(exam.id);
      toast.success(isEn ? "Exam deleted" : "تم حذف الامتحان");
      if (activeExam?.exam.id === exam.id) setActiveExam(null);
      load();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to delete exam" : "فشل حذف الامتحان"));
    }
  };

  const handleIssue = async () => {
    if (!issueFor) return;
    try {
      await issueCertificateApi({
        studentId: issueFor.studentId,
        examId: issueFor.examId || null,
        type: issueType,
        title: issueFor.title,
      });
      toast.success(isEn ? "Certificate issued" : "تم إصدار الشهادة");
      setIssueFor(null);
      if (section === "certificates") load();
      if (activeExam) await openExam(activeExam.exam);
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to issue certificate" : "فشل إصدار الشهادة"));
    }
  };

  const handleDeleteCertificate = async (certificate: any) => {
    if (!window.confirm(isEn ? "Delete this certificate?" : "حذف هذه الشهادة؟")) return;
    try {
      await deleteCertificateApi(certificate.id);
      toast.success(isEn ? "Certificate deleted" : "تم حذف الشهادة");
      load();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to delete certificate" : "فشل حذف الشهادة"));
    }
  };

  const summary = useMemo(
    () => ({
      draft: exams.filter((exam) => exam.status === "DRAFT").length,
      published: exams.filter((exam) => exam.status === "PUBLISHED").length,
    }),
    [exams]
  );

  return (
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
      <EducationPageHeader
        tab="exams"
        count={section === "exams" ? exams.length : certificates.length}
        actions={
          <>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              aria-label={isEn ? "Refresh" : "تحديث"}
              title={isEn ? "Refresh" : "تحديث"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 sm:h-9 sm:w-9"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            {section === "exams" ? (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? "Add exam" : "إضافة امتحان"}</span>
              </button>
            ) : null}
          </>
        }
      />

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <div className="px-2.5 py-2 sm:px-3">
          <EducationSegments<"exams" | "certificates">
            label={isEn ? "Section" : "القسم"}
            value={section}
            onChange={setSection}
            options={[
              { value: "exams", label: isEn ? "Exams" : "الامتحانات" },
              { value: "certificates", label: isEn ? "Certificates" : "الشهادات" },
            ]}
          />
        </div>

        {section === "exams" ? (
          <div className="border-t border-border/70">
            <EducationStatStrip
              items={[
                { key: "draft", label: isEn ? "Drafts" : "مسودات", value: summary.draft },
                { key: "published", label: isEn ? "Published" : "منشورة", value: summary.published, tone: "success" },
              ]}
            />
          </div>
        ) : null}

        <div className="border-t border-border/70">
          {section === "exams" ? (
            loading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {isEn ? "Loading..." : "جارٍ التحميل..."}
              </div>
            ) : exams.length === 0 ? (
              <div className="space-y-3 px-4 py-10 text-center">
                <p className="text-xs text-muted-foreground">
                  {isEn ? "No exams yet" : "لا توجد امتحانات بعد"}
                </p>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{isEn ? "Add exam" : "إضافة امتحان"}</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-border/70">
                {exams.map((exam) => (
                  <div
                    key={exam.id}
                    className="flex flex-col justify-between gap-2.5 p-3 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:px-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">{exam.title}</span>
                        <span className="rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {typeLabel(exam.type, isEn)}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            exam.status === "PUBLISHED"
                              ? "border border-success/20 bg-success/10 text-success"
                              : exam.status === "CLOSED"
                              ? "bg-muted text-muted-foreground"
                              : "border border-warning/20 bg-warning/10 text-warning"
                          }`}
                        >
                          {statusLabel(exam.status, isEn)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        <span className="font-mono tabular-nums">{exam.maxScore}</span> {isEn ? "pts" : "درجة"} ·{" "}
                        <span className="font-mono tabular-nums">{exam.resultsCount || 0}</span>{" "}
                        {isEn ? "graded" : "مصحح"}
                        {exam.scheduledAt ? (
                          <>
                            {" · "}
                            <span className="font-mono tabular-nums">{formatDate(exam.scheduledAt)}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openExam(exam)}
                        className="inline-flex h-10 items-center rounded-lg border border-border/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-8 sm:px-2.5 sm:text-[11px]"
                      >
                        {isEn ? "Grades" : "الدرجات"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(exam)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-destructive transition-colors hover:bg-destructive/10 sm:h-8 sm:w-8"
                        aria-label={isEn ? "Delete" : "حذف"}
                        title={isEn ? "Delete" : "حذف"}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : loading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {isEn ? "Loading..." : "جارٍ التحميل..."}
            </div>
          ) : certificates.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-muted-foreground">
              {isEn ? "No certificates yet" : "لا توجد شهادات بعد"}
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {certificates.map((certificate) => (
                <div
                  key={certificate.id}
                  className="flex flex-col justify-between gap-2.5 p-3 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:px-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">{certificate.title}</span>
                      <span className="rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {certTypeLabel(certificate.type, isEn)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {certificate.studentName || "…"} ·{" "}
                      <span className="font-mono tabular-nums">{certificate.serialNumber}</span> ·{" "}
                      <span className="font-mono tabular-nums">{formatDate(certificate.issuedAt)}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center justify-end gap-1.5">
                    <a
                      href={certificatePdfUrl(certificate.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 items-center gap-1 rounded-lg border border-border/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-8 sm:px-2.5 sm:text-[11px]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      PDF
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteCertificate(certificate)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-destructive transition-colors hover:bg-destructive/10 sm:h-8 sm:w-8"
                      aria-label={isEn ? "Delete" : "حذف"}
                      title={isEn ? "Delete" : "حذف"}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md space-y-3 rounded-xl border border-border/70 bg-card p-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                {isEn ? "Add exam" : "إضافة امتحان"}
              </h3>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label={isEn ? "Close" : "إغلاق"}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <label className="block text-[11px] text-muted-foreground">
              {isEn ? "Title" : "العنوان"}
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] text-muted-foreground">
                {isEn ? "Type" : "النوع"}
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground"
                >
                  <option value="QUIZ">{typeLabel("QUIZ", isEn)}</option>
                  <option value="EXAM">{typeLabel("EXAM", isEn)}</option>
                  <option value="ASSESSMENT">{typeLabel("ASSESSMENT", isEn)}</option>
                </select>
              </label>
              <label className="block text-[11px] text-muted-foreground">
                {isEn ? "Max score" : "الدرجة العظمى"}
                <input
                  type="number"
                  min={1}
                  value={form.maxScore}
                  onChange={(e) => setForm({ ...form, maxScore: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-1.5 font-mono text-xs tabular-nums text-foreground"
                />
              </label>
            </div>
            <label className="block text-[11px] text-muted-foreground">
              {isEn ? "Scheduled at" : "موعد الامتحان"}
              <input
                type="date"
                value={form.scheduledAt}
                onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-1.5 font-mono text-xs tabular-nums text-foreground"
              />
            </label>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isEn ? "Create" : "إنشاء"}
            </button>
          </form>
        </div>
      ) : null}

      {activeExam ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-6 w-full max-w-2xl rounded-xl border border-border/70 bg-card">
            <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-foreground">{activeExam.exam.title}</h3>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {statusLabel(activeExam.exam.status, isEn)} ·{" "}
                  <span className="font-mono tabular-nums">{activeExam.exam.maxScore}</span> {isEn ? "pts" : "درجة"}
                </p>
              </div>
              <button type="button" onClick={() => setActiveExam(null)} aria-label={isEn ? "Close" : "إغلاق"}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            <div className="max-h-[55vh] divide-y divide-border/70 overflow-y-auto">
              {activeExam.students.length === 0 ? (
                <p className="p-4 text-xs text-muted-foreground">
                  {isEn ? "No students linked to this exam" : "لا يوجد طلاب مرتبطون بهذا الامتحان"}
                </p>
              ) : (
                activeExam.students.map((student) => (
                  <div key={student.studentId} className="flex items-center justify-between gap-2 px-4 py-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-foreground">{student.studentName}</span>
                      {student.code ? (
                        <span className="ms-2 font-mono text-[10px] tabular-nums text-muted-foreground">
                          {student.code}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={activeExam.exam.maxScore}
                        value={scores[student.studentId] ?? ""}
                        onChange={(e) => setScores({ ...scores, [student.studentId]: e.target.value })}
                        placeholder="…"
                        className="w-16 rounded-lg border border-border/70 bg-background px-2 py-1 text-center font-mono text-[11px] tabular-nums text-foreground"
                      />
                      <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                        /{activeExam.exam.maxScore}
                      </span>
                      {student.grade ? (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                          {student.grade}
                        </span>
                      ) : null}
                      {student.certificateId ? (
                        <a
                          href={certificatePdfUrl(student.certificateId)}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-border/70 p-1 text-success"
                          aria-label={isEn ? "Certificate" : "الشهادة"}
                        >
                          <Award className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setIssueFor({
                              studentId: student.studentId,
                              studentName: student.studentName,
                              examId: activeExam.exam.id,
                              title: activeExam.exam.title,
                            })
                          }
                          className="rounded border border-border/70 p-1 text-muted-foreground hover:bg-muted"
                          aria-label={isEn ? "Issue certificate" : "إصدار شهادة"}
                        >
                          <Award className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border/70 px-4 py-3">
              <button
                type="button"
                onClick={handleSaveScores}
                disabled={savingScores || activeExam.exam.status === "CLOSED"}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 sm:h-8 sm:text-[11px]"
              >
                {savingScores ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isEn ? "Save grades" : "حفظ الدرجات"}
              </button>
              {activeExam.exam.status !== "CLOSED" ? (
                <>
                  <button
                    type="button"
                    onClick={handlePublish}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 sm:h-8 sm:text-[11px]"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEn ? "Publish" : "نشر النتائج"}
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-semibold text-muted-foreground hover:bg-muted sm:h-8 sm:text-[11px]"
                  >
                    {isEn ? "Close exam" : "إغلاق الامتحان"}
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {issueFor ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl border border-border/70 bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">
              {isEn ? "Issue certificate" : "إصدار شهادة"} - {issueFor.studentName}
            </h3>
            <label className="block text-[11px] text-muted-foreground">
              {isEn ? "Type" : "نوع الشهادة"}
              <select
                value={issueType}
                onChange={(e) => setIssueType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground"
              >
                <option value="ACHIEVEMENT">{certTypeLabel("ACHIEVEMENT", isEn)}</option>
                <option value="LEVEL">{certTypeLabel("LEVEL", isEn)}</option>
                <option value="COURSE">{certTypeLabel("COURSE", isEn)}</option>
              </select>
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIssueFor(null)}
                className="h-10 rounded-lg border border-border/70 px-3 text-xs text-muted-foreground hover:bg-muted sm:h-8 sm:text-[11px]"
              >
                {isEn ? "Cancel" : "إلغاء"}
              </button>
              <button
                type="button"
                onClick={handleIssue}
                className="h-10 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 sm:h-8 sm:text-[11px]"
              >
                {isEn ? "Issue" : "إصدار"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
