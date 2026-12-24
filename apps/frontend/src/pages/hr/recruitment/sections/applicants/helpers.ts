import { Applicant, ApplicantStatus } from "./types";

export const APPLICANT_STATUS_VALUES = new Set<ApplicantStatus>([
  "NEW",
  "REVIEWING",
  "INTERVIEW_SCHEDULED",
  "INTERVIEWED",
  "OFFERED",
  "HIRED",
  "REJECTED",
]);

export const normalizeSkills = (skills: unknown): string[] => {
  if (Array.isArray(skills)) {
    return skills.map((skill) => String(skill).trim()).filter(Boolean);
  }

  if (typeof skills === "string") {
    return skills
      .split(",")
      .map((skill) => skill.trim())
      .filter(Boolean);
  }

  return [];
};

export const normalizeApplicant = (applicant: any): Applicant => {
  const rawStatus = applicant?.status;
  const status: ApplicantStatus = APPLICANT_STATUS_VALUES.has(rawStatus)
    ? rawStatus
    : "NEW";

  return {
    ...applicant,
    id: applicant?.id || "",
    name: applicant?.name || "بدون اسم",
    email: applicant?.email || "بدون بريد",
    phone: applicant?.phone || "بدون هاتف",
    jobTitle: applicant?.jobTitle || applicant?.job?.title || "بدون وظيفة",
    jobId: applicant?.jobId || "",
    appliedDate: applicant?.appliedDate || applicant?.createdAt || "",
    status,
    experience: Number.isFinite(Number(applicant?.experience))
      ? Number(applicant.experience)
      : 0,
    education: applicant?.education || "غير محدد",
    skills: normalizeSkills(applicant?.skills),
  };
};

export const getStatusBadge = (
  status: Applicant["status"]
): { bg: string; text: string } => {
  const badges: Record<ApplicantStatus, { bg: string; text: string }> = {
    NEW: { bg: "bg-primary/10 text-primary border-primary", text: "جديد" },
    REVIEWING: {
      bg: "bg-warning/10 text-warning border-warning",
      text: "قيد المراجعة",
    },
    INTERVIEW_SCHEDULED: {
      bg: "bg-primary/10 text-primary border-primary",
      text: "مقابلة مجدولة",
    },
    INTERVIEWED: {
      bg: "bg-primary/10 text-primary border-primary",
      text: "تمت المقابلة",
    },
    OFFERED: {
      bg: "bg-success/10 text-success border-success",
      text: "تم العرض",
    },
    HIRED: {
      bg: "bg-success/10 text-success border-success",
      text: "تم التوظيف",
    },
    REJECTED: {
      bg: "bg-destructive/10 text-destructive border-destructive",
      text: "مرفوض",
    },
  };
  return badges[status] || badges.NEW;
};

export const filterApplicantsList = (
  applicants: Applicant[],
  searchTerm: string,
  filterStatus: string
): Applicant[] => {
  const normalizedSearchTerm = searchTerm.toLowerCase();
  return applicants.filter((applicant) => {
    const searchableText = [
      applicant.name,
      applicant.email,
      applicant.phone,
      applicant.jobTitle,
    ]
      .join(" ")
      .toLowerCase();
    const matchesSearch = searchableText.includes(normalizedSearchTerm);
    const matchesFilter =
      filterStatus === "all" || applicant.status === filterStatus;
    return matchesSearch && matchesFilter;
  });
};
