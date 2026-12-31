import React from "react";
import { useTranslation } from "react-i18next";
import {
  BuildingOfficeIcon,
  ChartBarIcon,
  PaintBrushIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { CompanyTab, TabConfig } from "./types";

interface CompanySettingsHeaderProps {
  activeTab: CompanyTab;
  onTabChange: (tab: CompanyTab) => void;
  isOwner: boolean;
}

export const CompanySettingsHeader: React.FC<CompanySettingsHeaderProps> = ({
  activeTab,
  onTabChange,
  isOwner,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n?.language?.startsWith("en") ?? false;

  const tabs: TabConfig[] = [
    { id: "general", label: isEn ? "General" : "عام", icon: BuildingOfficeIcon },
    { id: "appearance", label: isEn ? "Appearance" : "المظهر", icon: PaintBrushIcon },
    { id: "usage", label: isEn ? "Usage" : "الاستخدام", icon: ChartBarIcon },
  ];

  if (isOwner) {
    tabs.push({ id: "ownership", label: isEn ? "Ownership" : "الملكية", icon: ShieldCheckIcon });
  }

  return (
    <div className="mb-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">
          {isEn ? "Company Settings" : "إعدادات الشركة"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isEn ? "Manage company settings and subscriptions" : "إدارة إعدادات الشركة والاشتراكات"}
        </p>
      </div>

      {/* Tabs Header */}
      <div className="border-b border-border dark:border-border">
        <nav
          className="-mb-px flex gap-3 overflow-x-auto scrollbar-none sm:gap-8"
          aria-label="Tabs"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`${
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border dark:text-muted-foreground dark:hover:text-muted-foreground"
                } group inline-flex shrink-0 items-center py-4 px-1 border-b-2 font-medium text-sm transition-colors duration-200`}
              >
                <Icon
                  className={`${
                    isActive
                      ? "text-primary dark:text-primary"
                      : "text-muted-foreground group-hover:text-muted-foreground dark:text-muted-foreground"
                  } -ms-0.5 me-2 h-5 w-5`}
                  aria-hidden="true"
                />
                <span className="me-2">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
