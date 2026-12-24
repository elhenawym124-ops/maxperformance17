import { PipelineStage, StageApplicant } from "./types";

export const DEFAULT_PIPELINE_STAGES: PipelineStage[] = [
  { id: "NEW", name: "جديد", count: 0, color: "blue" },
  { id: "REVIEWING", name: "قيد المراجعة", count: 0, color: "amber" },
  {
    id: "INTERVIEW_SCHEDULED",
    name: "مقابلة مجدولة",
    count: 0,
    color: "purple",
  },
  { id: "INTERVIEWED", name: "تمت المقابلة", count: 0, color: "indigo" },
  { id: "OFFERED", name: "تم العرض", count: 0, color: "green" },
  { id: "HIRED", name: "تم التوظيف", count: 0, color: "emerald" },
  { id: "REJECTED", name: "مرفوض", count: 0, color: "red" },
];

export const normalizeStageApplicant = (applicant: any): StageApplicant => ({
  ...applicant,
  id: applicant?.id || "",
  name: applicant?.name || "بدون اسم",
  email: applicant?.email || "بدون بريد",
  phone: applicant?.phone || "",
  status: applicant?.status || "NEW",
  createdAt: applicant?.createdAt,
  jobTitle: applicant?.jobTitle || applicant?.job?.title || "بدون وظيفة",
  job: applicant?.job || null,
});

export const getPipelineStageColorClasses = (color: string): string => {
  const colors: Record<string, string> = {
    blue: "bg-primary/10 border-primary text-primary",
    amber: "bg-warning/10 border-warning text-warning",
    purple: "bg-primary/10 border-primary text-primary",
    indigo: "bg-primary/10 border-primary text-primary",
    green: "bg-success/10 border-success text-success",
    emerald: "bg-success/10 border-success text-success",
    red: "bg-destructive/10 border-destructive text-destructive",
  };

  return colors[color] || colors.blue;
};
