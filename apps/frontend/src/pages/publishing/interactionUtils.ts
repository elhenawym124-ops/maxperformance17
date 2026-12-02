import type { MatchType } from "../../services/socialInteractionsService";

export interface RuleDraft {
  name: string;
  pageId: string;
  matchType: MatchType;
  keywords: string;
  excludeKeywords: string;
  replyTemplate: string;
  dmTemplate: string;
  isActive: boolean;
}

export const emptyRuleDraft = (): RuleDraft => ({
  name: "",
  pageId: "",
  matchType: "contains",
  keywords: "",
  excludeKeywords: "",
  replyTemplate: "",
  dmTemplate: "",
  isActive: true,
});

export const validateRuleDraft = (draft: RuleDraft): string | null => {
  if (!draft.name.trim()) return "اسم الأتمتة مطلوب";
  if (draft.matchType !== "any" && !draft.keywords.trim()) {
    return "أضف كلمة مفتاحية واحدة على الأقل";
  }
  if (!draft.replyTemplate.trim() && !draft.dmTemplate.trim()) {
    return "أضف رداً عاماً أو رسالة خاصة على الأقل";
  }
  return null;
};

export const MATCH_TYPES: { value: MatchType; label: string; hint: string }[] = [
  { value: "any", label: "أي تعليق", hint: "يتفاعل مع كل تعليق جديد" },
  { value: "contains", label: "يحتوي على", hint: "أي جزء من النص يطابق الكلمة" },
  { value: "word", label: "كلمة كاملة", hint: "تطابق الكلمة كوحدة مستقلة" },
  { value: "exact", label: "نص مطابق", hint: "التعليق كله يساوي الكلمة" },
];

export const matchTypeLabel = (value: string): string =>
  MATCH_TYPES.find((item) => item.value === value)?.label || value;

export const runStatusLabel = (value: string): string => {
  if (value === "SENT") return "تم الإرسال";
  if (value === "SKIPPED") return "تم التخطي";
  if (value === "FAILED") return "فشل";
  return value;
};

export const runStatusTone = (value: string): string => {
  if (value === "SENT") return "text-success";
  if (value === "SKIPPED") return "text-warning";
  if (value === "FAILED") return "text-destructive";
  return "text-muted-foreground";
};
