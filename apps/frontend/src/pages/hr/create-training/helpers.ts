import { TrainingStatusOption, TrainingTypeOption } from "./types";

export const TRAINING_TYPES: TrainingTypeOption[] = [
  { value: "technical", label: "تقني / فني" },
  { value: "soft-skills", label: "مهارات ناعمة / تواصل" },
  { value: "management", label: "إداري / قيادي" },
  { value: "safety", label: "صحة وسلامة مهنية" },
  { value: "language", label: "لغات" },
  { value: "compliance", label: "امتثال وقوانين" },
  { value: "other", label: "أخرى" },
];

export const TRAINING_STATUS_OPTIONS: TrainingStatusOption[] = [
  {
    value: "PLANNED",
    label: "مخطط",
    color: "bg-primary text-primary border-primary",
  },
  {
    value: "ONGOING",
    label: "قيد التنفيذ",
    color: "bg-warning text-warning border-warning",
  },
  {
    value: "COMPLETED",
    label: "مكتمل",
    color: "bg-success text-success border-success",
  },
  {
    value: "CANCELLED",
    label: "ملغي",
    color: "bg-destructive text-destructive border-destructive",
  },
];
