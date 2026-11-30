import {
  HomeIcon,
  UserGroupIcon,
  ComputerDesktopIcon,
  ClipboardDocumentListIcon,
  TagIcon,
  PlusIcon,
  DocumentIcon,
  DocumentTextIcon,
  WrenchScrewdriverIcon,
  ChartBarIcon,
} from "@heroicons/react/24/outline";
import {
  AssetDashboardSection,
  AssetDashboardSectionId,
  AssetReportCardConfig,
} from "./types";

export const ASSET_DASHBOARD_SECTIONS: AssetDashboardSection[] = [
  { id: "overview", title: "نظرة عامة", icon: HomeIcon, color: "indigo" },
  {
    id: "manage",
    title: "إدارة الأصول",
    icon: ComputerDesktopIcon,
    color: "teal",
  },
  { id: "categories", title: "التصنيفات", icon: TagIcon, color: "cyan" },
  {
    id: "suppliers",
    title: "الموردون",
    icon: UserGroupIcon,
    color: "emerald",
  },
  {
    id: "custody",
    title: "العهد النشطة",
    icon: ClipboardDocumentListIcon,
    color: "amber",
  },
  {
    id: "documents",
    title: "الوثائق والمرفقات",
    icon: DocumentIcon,
    color: "pink",
  },
  { id: "requests", title: "طلبات العهدة", icon: PlusIcon, color: "emerald" },
  {
    id: "maintenance",
    title: "الصيانة والضمان",
    icon: WrenchScrewdriverIcon,
    color: "rose",
  },
  {
    id: "receipts",
    title: "النماذج الرسمية",
    icon: DocumentTextIcon,
    color: "violet",
  },
  { id: "reports", title: "التقارير", icon: ChartBarIcon, color: "blue" },
];

export const ASSET_REPORT_CARDS: AssetReportCardConfig[] = [
  {
    reportType: "all-assets",
    title: "كل الأصول",
    description: "تقرير شامل بكل الأصول مع تفاصيلها الكاملة",
    icon: DocumentTextIcon,
    borderClass: "border-info/20",
    iconWrapperClass: "bg-info/10",
    iconClass: "text-info",
  },
  {
    reportType: "current-custody",
    title: "العهد الحالية",
    description: "العهد الحالية لكل موظف مع التفاصيل",
    icon: UserGroupIcon,
    borderClass: "border-warning/20",
    iconWrapperClass: "bg-warning/10",
    iconClass: "text-warning",
  },
  {
    reportType: "available-assets",
    title: "الأصول المتاحة",
    description: "قائمة بالأصول المتاحة للتوزيع",
    icon: ComputerDesktopIcon,
    borderClass: "border-success/20",
    iconWrapperClass: "bg-success/10",
    iconClass: "text-success",
  },
  {
    reportType: "maintenance-assets",
    title: "في الصيانة",
    description: "الأصول الموجودة حالياً في الصيانة",
    icon: WrenchScrewdriverIcon,
    borderClass: "border-warning/20",
    iconWrapperClass: "bg-warning/10",
    iconClass: "text-warning",
  },
  {
    reportType: "lost-damaged-assets",
    title: "المفقودة/التالفة",
    description: "الأصول المفقودة أو التالفة",
    icon: DocumentIcon,
    borderClass: "border-destructive/20",
    iconWrapperClass: "bg-destructive/10",
    iconClass: "text-destructive",
  },
  {
    reportType: "total-value",
    title: "القيمة الإجمالية",
    description: "تقرير بالقيمة الإجمالية للأصول",
    icon: ChartBarIcon,
    borderClass: "border-primary/20",
    iconWrapperClass: "bg-primary/10",
    iconClass: "text-primary",
  },
];

export const getAssetSectionTitle = (
  activeSection: AssetDashboardSectionId,
): string =>
  ASSET_DASHBOARD_SECTIONS.find((s) => s.id === activeSection)?.title ||
  "نظرة عامة";

export const getAssetSectionColorClasses = (color: string) => {
  const colorStyles: Record<
    string,
    {
      bg: string;
      text: string;
      icon: string;
      hover: string;
      activeBg: string;
    }
  > = {
    indigo: {
      bg: "bg-primary/10",
      text: "text-primary",
      icon: "text-primary/50",
      hover: "hover:bg-primary/10",
      activeBg: "bg-primary",
    },
    teal: {
      bg: "bg-primary/10",
      text: "text-primary",
      icon: "text-primary/50",
      hover: "hover:bg-primary/10",
      activeBg: "bg-primary",
    },
    cyan: {
      bg: "bg-info/10",
      text: "text-info",
      icon: "text-info/50",
      hover: "hover:bg-info/10",
      activeBg: "bg-info",
    },
    emerald: {
      bg: "bg-success/10",
      text: "text-success",
      icon: "text-success/50",
      hover: "hover:bg-success/10",
      activeBg: "bg-success",
    },
    amber: {
      bg: "bg-warning/10",
      text: "text-warning",
      icon: "text-warning/50",
      hover: "hover:bg-warning/10",
      activeBg: "bg-warning",
    },
    pink: {
      bg: "bg-primary/10",
      text: "text-primary",
      icon: "text-primary/50",
      hover: "hover:bg-primary/10",
      activeBg: "bg-primary",
    },
    rose: {
      bg: "bg-destructive/10",
      text: "text-destructive",
      icon: "text-destructive/50",
      hover: "hover:bg-destructive/10",
      activeBg: "bg-destructive",
    },
    violet: {
      bg: "bg-primary/10",
      text: "text-primary",
      icon: "text-primary/50",
      hover: "hover:bg-primary/10",
      activeBg: "bg-primary",
    },
    blue: {
      bg: "bg-info/10",
      text: "text-info",
      icon: "text-info/50",
      hover: "hover:bg-info/10",
      activeBg: "bg-info",
    },
  };
  return colorStyles[color] || colorStyles.indigo;
};
