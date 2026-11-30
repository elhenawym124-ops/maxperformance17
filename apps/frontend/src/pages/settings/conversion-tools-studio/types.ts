import type { ReactNode } from "react";
import type { ConversionToolEntry } from "../conversionToolMeta";

export type StatusFilter = "all" | "active" | "inactive";

export interface CategoryStyle {
  iconBg: string;
  iconColor: string;
  badgeBg: string;
  label: string;
}

export const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  "product-conversion": {
    iconBg: "bg-info/10 dark:bg-info/40",
    iconColor: "text-info dark:text-info",
    badgeBg: "bg-info/10 border-info text-info dark:bg-info/40 dark:border-info dark:text-info",
    label: "صفحة المنتج",
  },
  "offers-bundles": {
    iconBg: "bg-success/10 dark:bg-success/40",
    iconColor: "text-success dark:text-success",
    badgeBg: "bg-success/10 border-success text-success dark:bg-success/40 dark:border-success dark:text-success",
    label: "العروض والحزم",
  },
  "growth-widgets": {
    iconBg: "bg-warning/10 dark:bg-warning/40",
    iconColor: "text-warning dark:text-warning",
    badgeBg: "bg-warning/10 border-warning text-warning dark:bg-warning/40 dark:border-warning dark:text-warning",
    label: "محفزات الشراء",
  },
  "selling-modes": {
    iconBg: "bg-primary/10 dark:bg-primary/40",
    iconColor: "text-primary dark:text-primary",
    badgeBg: "bg-primary/10 border-primary text-primary dark:bg-primary/40 dark:border-primary dark:text-primary",
    label: "أنماط البيع",
  },
  "reviews-social-proof": {
    iconBg: "bg-destructive/10 dark:bg-destructive/40",
    iconColor: "text-destructive dark:text-destructive",
    badgeBg: "bg-destructive/10 border-destructive text-destructive dark:bg-destructive/40 dark:border-destructive dark:text-destructive",
    label: "التقييمات والثقة",
  },
};

export interface CategoryTabItem {
  id: string;
  label: string;
  count: number;
}

export interface ToolCardProps {
  entry: ConversionToolEntry;
  toolLabel: string;
  toolBenefit: string;
  enabled: boolean;
  available: boolean;
  isSaving: boolean;
  onToggle: (nextValue: boolean) => void;
  preview: ReactNode;
}
