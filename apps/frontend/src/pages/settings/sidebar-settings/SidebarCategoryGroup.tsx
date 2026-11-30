import React from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeftIcon, Squares2X2Icon } from "@heroicons/react/24/outline";
import { AnimatePresence, motion } from "framer-motion";
import { Switch } from "../../../components/ui/switch";
import type {
  SidebarItem,
  SidebarSection,
  SidebarSectionSettings,
} from "../../../types/layout";
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
} from "./constants";

export interface SidebarCategoryGroupProps {
  category: string;
  sections: Array<{ sectionId: string; section: SidebarSectionSettings }>;
  sidebarSections: SidebarSection[];
  expandedSections: Record<string, boolean>;
  onToggleExpand: (id: string) => void;
  onSetSectionVisibility: (id: string, visible: boolean) => void;
  onSetItemVisibility: (sectionId: string, itemId: string, visible: boolean) => void;
}

export const SidebarCategoryGroup = React.memo<SidebarCategoryGroupProps>(
  function SidebarCategoryGroup({
    category,
    sections,
    sidebarSections,
    expandedSections,
    onToggleExpand,
    onSetSectionVisibility,
    onSetItemVisibility,
  }) {
    const { t } = useTranslation();
    const CatIcon = CATEGORY_ICONS[category] || Squares2X2Icon;
    const categoryColor =
      CATEGORY_COLORS[category] ||
      "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground ring-border dark:ring-border";
    const allSectionsVisible = sections.every(({ section }) => section.visible);

    return (
      <div className="overflow-hidden rounded-xl border border-border bg-white shadow-xs dark:border-border dark:bg-muted">
        <div className="flex items-center justify-between border-b border-border bg-gradient-to-l from-gray-50/70 to-white px-4 py-3 dark:border-border dark:from-gray-800/60 dark:to-gray-900">
          <div className="flex items-center gap-2">
            <span className={`rounded-xl p-1.5 ring-1 ${categoryColor}`}>
              <CatIcon className="h-4 w-4" />
            </span>
            <span className="text-sm font-bold text-foreground">
              {t(
                `sidebar.category${category.charAt(0).toUpperCase()}${category.slice(1)}`
              )}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-mono tabular-nums text-foreground dark:bg-muted dark:text-muted-foreground">
              {t("sidebar.sidebarSectionsCount", { count: sections.length })}
            </span>
          </div>
          <Switch
            checked={allSectionsVisible}
            onCheckedChange={(checked) => {
              sections.forEach(({ sectionId }) =>
                onSetSectionVisibility(sectionId, checked)
              );
            }}
            size="sm"
          />
        </div>
        <div className="divide-y divide-border dark:divide-border">
          {sections.map(({ sectionId, section }) => {
            const sectionDef = sidebarSections.find(
              (s: SidebarSection) => s.id === sectionId
            );
            const sectionTitle = sectionDef?.title || sectionId;
            const isExpanded = expandedSections[sectionId] ?? true;
            const entries = Object.entries(section.items);

            return (
              <div key={sectionId}>
                <button
                  type="button"
                  onClick={() => onToggleExpand(sectionId)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-right transition hover:bg-muted dark:hover:bg-muted"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <ChevronLeftIcon
                      className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ${
                        isExpanded ? "" : "-rotate-90"
                      }`}
                    />
                    <span className="truncate text-sm font-medium text-foreground dark:text-muted-foreground">
                      {sectionTitle}
                    </span>
                    <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-muted-foreground dark:bg-muted dark:text-muted-foreground">
                      {entries.length}
                    </span>
                  </div>
                  <div
                    className="flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Switch
                      checked={section.visible}
                      onCheckedChange={(checked) =>
                        onSetSectionVisibility(sectionId, checked)
                      }
                      size="sm"
                    />
                  </div>
                </button>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: "auto" }}
                      exit={{ height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-border dark:border-border">
                        {entries.map(([itemId, item]) => {
                          const itemDef = sectionDef?.items.find(
                            (i: SidebarItem) =>
                              (i.itemId || i.to.replace(/[^a-zA-Z0-9]/g, "_")) === itemId
                          );
                          return (
                            <div
                              key={itemId}
                              className="flex items-center justify-between px-6 py-2 transition hover:bg-muted dark:hover:bg-muted"
                            >
                              <div className="ms-2 min-w-0 flex-1">
                                <p
                                  className={`truncate text-xs font-medium ${
                                    item.visible
                                      ? "text-foreground"
                                      : "text-muted-foreground line-through dark:text-muted-foreground"
                                  }`}
                                >
                                  {item.label || itemDef?.label || itemId}
                                </p>
                              </div>
                              <Switch
                                checked={item.visible}
                                onCheckedChange={(checked) =>
                                  onSetItemVisibility(sectionId, itemId, checked)
                                }
                                size="sm"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
