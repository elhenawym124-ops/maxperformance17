import {
  JobExperienceLevel,
  JobPostingStatus,
  JobPostingType,
  NewJobForm,
} from "./types";

export const createInitialJobForm = (): NewJobForm => ({
  title: "",
  department: "",
  location: "",
  type: "FULL_TIME",
  experienceLevel: "MID",
  salaryMin: "",
  salaryMax: "",
  description: "",
  requirements: "",
  responsibilities: "",
  closingDate: "",
});

export const getJobStatusBadge = (
  status: JobPostingStatus,
): { bg: string; text: string } => {
  const badges: Record<JobPostingStatus, { bg: string; text: string }> = {
    DRAFT: {
      bg: "bg-muted text-foreground border-border",
      text: "مسودة",
    },
    ACTIVE: {
      bg: "bg-success/10 text-success border-success",
      text: "نشط",
    },
    CLOSED: {
      bg: "bg-destructive/10 text-destructive border-destructive",
      text: "مغلق",
    },
    ON_HOLD: {
      bg: "bg-warning/10 text-warning border-warning",
      text: "معلق",
    },
  };
  return badges[status] || badges.DRAFT;
};

export const getJobTypeLabel = (type: JobPostingType): string => {
  const labels: Record<JobPostingType, string> = {
    FULL_TIME: "دوام كامل",
    PART_TIME: "دوام جزئي",
    CONTRACT: "عقد",
    INTERNSHIP: "تدريب",
  };
  return labels[type] || type;
};

export const getJobExperienceLabel = (level: JobExperienceLevel): string => {
  const labels: Record<JobExperienceLevel, string> = {
    ENTRY: "مبتدئ",
    JUNIOR: "Junior",
    MID: "Mid-Level",
    SENIOR: "Senior",
    LEAD: "Lead",
  };
  return labels[level] || level;
};

export const normalizeTextList = (value: string[] | string | undefined): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    return value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }
  return [];
};
