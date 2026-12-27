import React from "react";
import { useTranslation } from "react-i18next";
import {
  CalendarClock,
  FileSpreadsheet,
  PackageCheck,
  ScanText,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SettingsSection } from "../components/SettingsPagePrimitives";
import { ToggleCard } from "./ToggleCard";
import {
  dateModeToFlags,
  getDocumentDateMode,
  getItemQuantityMode,
  type DocumentDateDisplayMode,
  type ItemQuantityDisplayMode,
} from "../../../utils/orderDocumentFormatting";
import type { SlipSettings } from "./types";

export interface SlipTabContentProps {
  slip: SlipSettings;
  slipFlags: readonly (readonly [keyof SlipSettings, string])[];
  orientationLabelMap: Record<string, string>;
  onUpdateSlip: (updates: Partial<SlipSettings>) => void;
}

export function SlipTabContent({
  slip,
  slipFlags,
  orientationLabelMap,
  onUpdateSlip,
}: SlipTabContentProps) {
  const { t } = useTranslation();
  const dateMode = getDocumentDateMode(slip);
  const quantityMode = getItemQuantityMode(slip);
  const hasDateEnabled = dateMode !== "none";

  return (
    <div className="space-y-5 pt-0">
      <div className="grid gap-5 xl:grid-cols-2">
        {/* Document Setup */}
        <SettingsSection
          icon={PackageCheck}
          title={t("orderInvoiceSettings.k_41")}
          description={t("orderInvoiceSettings.k_42")}
          accentClassName="bg-primary/10 text-primary ring-primary/70 dark:bg-primary/15 dark:text-primary"
          surfaceClassName="bg-white/90 dark:bg-muted"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="slip-title">
                {t("orderInvoiceSettings.k_43")}
              </Label>
              <Input
                id="slip-title"
                value={slip.documentTitle}
                onChange={(e) =>
                  onUpdateSlip({ documentTitle: e.target.value })
                }
                className="h-11 rounded-xl"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="slip-subtitle">
                {t("orderInvoiceSettings.k_44")}
              </Label>
              <Input
                id="slip-subtitle"
                value={slip.documentSubtitle}
                onChange={(e) =>
                  onUpdateSlip({ documentSubtitle: e.target.value })
                }
                className="h-11 rounded-xl"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="slip-page-size">
                {t("orderInvoiceSettings.k_45")}
              </Label>
              <Select
                value={slip.pageSize}
                onValueChange={(value) =>
                  onUpdateSlip({
                    pageSize: value as SlipSettings["pageSize"],
                  })
                }
              >
                <SelectTrigger
                  id="slip-page-size"
                  aria-label={t("orderInvoiceSettings.k_45")}
                  className="h-11 rounded-xl"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="A4">A4</SelectItem>
                  <SelectItem value="A5">A5</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="slip-orientation">
                {t("orderInvoiceSettings.k_25")}
              </Label>
              <Select
                value={slip.pageOrientation}
                onValueChange={(value) =>
                  onUpdateSlip({
                    pageOrientation: value as SlipSettings["pageOrientation"],
                  })
                }
              >
                <SelectTrigger
                  id="slip-orientation"
                  aria-label={t("orderInvoiceSettings.k_25")}
                  className="h-11 rounded-xl"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="portrait">
                    {orientationLabelMap.portrait}
                  </SelectItem>
                  <SelectItem value="landscape">
                    {orientationLabelMap.landscape}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="slip-accent-color">
              {t("orderInvoiceSettings.k_47")}
            </Label>
            <div className="flex items-center gap-3">
              <input
                id="slip-accent-color"
                type="color"
                value={slip.accentColor}
                onChange={(e) =>
                  onUpdateSlip({ accentColor: e.target.value })
                }
                className="size-11 cursor-pointer rounded-xl border border-border bg-white p-1 dark:border-border dark:bg-muted"
              />
              <Input
                value={slip.accentColor}
                onChange={(e) =>
                  onUpdateSlip({ accentColor: e.target.value })
                }
                className="h-11 rounded-xl font-mono"
              />
            </div>
          </div>
        </SettingsSection>

        {/* Operational Display Flags */}
        <SettingsSection
          icon={FileSpreadsheet}
          title={t("orderInvoiceSettings.k_31")}
          description={t("orderInvoiceSettings.k_32")}
          accentClassName="bg-warning/10 text-warning ring-warning/70 dark:bg-warning/15 dark:text-warning"
          surfaceClassName="bg-white/90 dark:bg-muted"
        >
          <div className="space-y-3">
            {slipFlags.map(([key, label]) => (
              <ToggleCard
                key={String(key)}
                title={label}
                description={t("orderInvoiceSettings.k_48", { label })}
                checked={Boolean(slip[key])}
                onCheckedChange={(checked) =>
                  onUpdateSlip({ [key]: checked })
                }
              />
            ))}
          </div>
        </SettingsSection>
      </div>

      {/* Waybill Dates & Quantity Display */}
      <SettingsSection
        icon={CalendarClock}
        title={t(
          "orderInvoiceSettings.waybillOptionsTitle",
          "خيارات التاريخ والكميات في بوليصة التجهيز والشحن"
        )}
        description=""
        accentClassName="bg-primary/10 text-primary ring-primary/70 dark:bg-primary/15 dark:text-primary"
        surfaceClassName="bg-white/90 dark:bg-muted"
      >
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="slip-date-mode">
                {t(
                  "orderInvoiceSettings.dateDisplayLabel",
                  "التاريخ الظاهر على البوليصة"
                )}
              </Label>
              <Select
                value={dateMode}
                onValueChange={(value) =>
                  onUpdateSlip(dateModeToFlags(value as DocumentDateDisplayMode))
                }
              >
                <SelectTrigger
                  id="slip-date-mode"
                  aria-label={t(
                    "orderInvoiceSettings.dateDisplayLabel",
                    "التاريخ الظاهر على البوليصة"
                  )}
                  className="h-11 w-full min-w-0 rounded-xl"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {t("orderInvoiceSettings.dateDisplayNone", "بدون تاريخ")}
                  </SelectItem>
                  <SelectItem value="order">
                    {t(
                      "orderInvoiceSettings.dateDisplayOrder",
                      "تاريخ الطلب فقط"
                    )}
                  </SelectItem>
                  <SelectItem value="print">
                    {t(
                      "orderInvoiceSettings.dateDisplayPrint",
                      "تاريخ الطباعة فقط"
                    )}
                  </SelectItem>
                  <SelectItem value="both">
                    {t(
                      "orderInvoiceSettings.dateDisplayBoth",
                      "تاريخ الطلب وتاريخ الطباعة معاً"
                    )}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className={hasDateEnabled ? "" : "opacity-55 pointer-events-none"}>
              <ToggleCard
                title={t(
                  "orderInvoiceSettings.showDateTimeLabel",
                  "تضمين الوقت مع التاريخ"
                )}
                description=""
                checked={Boolean(slip.showDateTime)}
                onCheckedChange={(checked) =>
                  onUpdateSlip({ showDateTime: checked })
                }
              />
            </div>
          </div>

          <div className="min-w-0 space-y-3">
            <div className="space-y-2">
              <Label htmlFor="slip-quantity-mode">
                {t(
                  "orderInvoiceSettings.quantityDisplayLabel",
                  "طريقة عرض عدد القطع في الجدول"
                )}
              </Label>
              <Select
                value={quantityMode}
                onValueChange={(value) =>
                  onUpdateSlip({
                    splitItemQuantityRows:
                      (value as ItemQuantityDisplayMode) === "split",
                  })
                }
              >
                <SelectTrigger
                  id="slip-quantity-mode"
                  aria-label={t(
                    "orderInvoiceSettings.quantityDisplayLabel",
                    "طريقة عرض عدد القطع في الجدول"
                  )}
                  className="h-11 w-full min-w-0 rounded-xl"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="grouped">
                    {t(
                      "orderInvoiceSettings.quantityDisplayGrouped",
                      "صف واحد مكتوب فيه العدد (الافتراضي)"
                    )}
                  </SelectItem>
                  <SelectItem value="split">
                    {t(
                      "orderInvoiceSettings.quantityDisplaySplit",
                      "كل قطعة في صف منفصل (العدد = 1 لكل صف)"
                    )}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </SettingsSection>

      {/* Instructions & Notes */}
      <SettingsSection
        icon={ScanText}
        title="تعليمات التشغيل وملاحظات التجهيز"
        description="توجيهات تظهر للمجهز داخل مستند التجهيز لتسهيل إعداد وتغليف الشحنة بدقة."
        accentClassName="bg-muted text-foreground ring-border dark:bg-muted dark:text-muted-foreground"
        surfaceClassName="bg-white/90 dark:bg-muted"
      >
        <div className="grid gap-5 xl:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="slip-instructions">
              تعليمات التجهيز الافتراضية
            </Label>
            <Textarea
              id="slip-instructions"
              rows={4}
              value={slip.preparationInstructions}
              onChange={(e) =>
                onUpdateSlip({ preparationInstructions: e.target.value })
              }
              className="rounded-xl"
              placeholder="اكتب تعليمات التجهيز التي تظهر للمجهز..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="slip-footer">
              ملاحظة التذييل في مستند التجهيز
            </Label>
            <Textarea
              id="slip-footer"
              rows={4}
              value={slip.footerNote}
              onChange={(e) =>
                onUpdateSlip({ footerNote: e.target.value })
              }
              className="rounded-xl"
              placeholder="ملاحظة ختامية في أسفل مستند التجهيز..."
            />
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
