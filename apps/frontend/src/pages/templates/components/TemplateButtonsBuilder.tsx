import React from "react";
import { Switch } from "@/components/ui/switch";
import { PlusIcon, GlobeAltIcon, LinkIcon, XCircleIcon } from "@heroicons/react/24/outline";
import FieldHint from "./FieldHint";
import type { TemplateButton, TemplateFormState, TemplateSlot, TemplateScopeConfig } from "../types";

export interface TemplateButtonsBuilderProps {
  dialogSlot: TemplateSlot;
  templateForm: TemplateFormState;
  setTemplateForm: React.Dispatch<React.SetStateAction<TemplateFormState>>;
  config: TemplateScopeConfig;
  statusOptions: Array<{ value: string; label: string }>;
  addButton: () => void;
  addLinkButton: () => void;
  addUrlButton: () => void;
  updateButton: (index: number, patch: Partial<TemplateButton>) => void;
  removeButton: (index: number) => void;
}

export default function TemplateButtonsBuilder({
  dialogSlot,
  templateForm,
  setTemplateForm,
  config,
  statusOptions,
  addButton,
  addLinkButton,
  addUrlButton,
  updateButton,
  removeButton,
}: TemplateButtonsBuilderProps) {
  if (!config.features.enableButtons) return null;

  return (
    <div className="rounded-lg border border-border/70 p-3 dark:border-slate-700">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1 text-xs font-medium text-foreground dark:text-muted-foreground">
          الأزرار التفاعلية
          {dialogSlot === "meta" && templateForm.metaTemplateName && (
            <FieldHint text="الأزرار الحالية معتمدة على ميتا - أي تعديل يحتاج «إرسال للمراجعة من جديد»" />
          )}
        </label>
        <Switch
          checked={templateForm.hasButtons}
          onCheckedChange={(val) => setTemplateForm((p) => ({ ...p, hasButtons: val }))}
          aria-label="الأزرار التفاعلية"
        />
      </div>

      {templateForm.hasButtons && (
        <div className="mt-3 space-y-2">
          {templateForm.buttons.map((btn, idx) => (
            <div
              key={btn.id || idx}
              className="rounded-lg border border-border/70 bg-muted/30/50 p-2 dark:border-slate-700 dark:bg-slate-800/40"
            >
              <div className="flex items-end gap-2">
                <div className="w-32">
                  <label className="mb-0.5 block text-[10px] font-medium text-muted-foreground dark:text-muted-foreground">نوع الزر</label>
                  <select
                    value={btn.type || "QUICK_REPLY"}
                    onChange={(e) => {
                      const type = e.target.value as "QUICK_REPLY" | "LINK" | "URL";
                      updateButton(idx, {
                        type,
                        action: type === "QUICK_REPLY" ? (btn.action === "LINK" || btn.action === "URL" ? "CONFIRMED" : btn.action) : type,
                      });
                    }}
                    className="w-full rounded-lg border border-border/70 px-2 py-1.5 text-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="QUICK_REPLY">{config.features.quickReplyActions ? "إجراء سريع" : "تغيير الحالة"}</option>
                    <option value="LINK">صفحة العميل</option>
                    <option value="URL">رابط</option>
                  </select>
                </div>
                <div className="flex-1">
                  <label className="mb-0.5 block text-[10px] font-medium text-muted-foreground dark:text-muted-foreground">نص الزر</label>
                  <input
                    type="text"
                    value={btn.text}
                    onChange={(e) => updateButton(idx, { text: e.target.value })}
                    className="w-full rounded-lg border border-border/70 px-2.5 py-1.5 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    placeholder={btn.type === "LINK" ? "مثال: صفحتي على المتجر" : btn.type === "URL" ? "مثال: الوصول للورشة" : "مثال: تأكيد الأوردر"}
                  />
                </div>
                {btn.type === "LINK" ? (
                  <div className="flex-1 pb-1">
                    <p className="text-[11px] text-indigo-600 dark:text-indigo-400" title="يفتح صفحة العميل على متجركم حسب رقم الواتساب تلقائياً">
                      رابط صفحة العميل
                    </p>
                  </div>
                ) : btn.type === "URL" ? (
                  <div className="flex-1 pb-1">
                    <p className="text-[11px] text-indigo-600 dark:text-indigo-400" title="رابط ثابت في كل الرسائل، أو متغيّر في آخره {{1}}">
                      رابط خارجي
                    </p>
                  </div>
                ) : (
                  <div className="flex-1">
                    <label className="mb-0.5 block text-[10px] font-medium text-muted-foreground dark:text-muted-foreground">عند الضغط</label>
                    <select
                      value={btn.action}
                      onChange={(e) => updateButton(idx, { action: e.target.value })}
                      className="w-full rounded-lg border border-border/70 px-2.5 py-1.5 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {statusOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => removeButton(idx)}
                  title="حذف الزر"
                  className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition hover:bg-red-50 hover:text-destructive dark:hover:bg-red-900/20 dark:hover:text-destructive"
                >
                  <XCircleIcon className="h-4 w-4" />
                </button>
              </div>
              {btn.type === "URL" && (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-3">
                    <label className="mb-0.5 block text-[10px] font-medium text-muted-foreground dark:text-muted-foreground">الرابط</label>
                    <input
                      type="url"
                      dir="ltr"
                      value={btn.url || ""}
                      onChange={(e) => updateButton(idx, { url: e.target.value })}
                      className="w-full rounded-lg border border-border/70 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      placeholder="https://maxp.online/api/v1/education/demo-day/public/join/{{1}}"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-medium text-muted-foreground dark:text-muted-foreground">اسم المتغيّر</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={btn.urlVariable || ""}
                      onChange={(e) => updateButton(idx, { urlVariable: e.target.value })}
                      className="w-full rounded-lg border border-border/70 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      placeholder="demoDayId"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-0.5 block text-[10px] font-medium text-muted-foreground dark:text-muted-foreground">قيمة تجريبية للرابط</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={btn.exampleParam || ""}
                      onChange={(e) => updateButton(idx, { exampleParam: e.target.value })}
                      className="w-full rounded-lg border border-border/70 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      placeholder="demo_1"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}

          <div className="flex gap-2">
            {templateForm.buttons.length < 3 && (
              <button
                type="button"
                onClick={addButton}
                title="الحد الأقصى 3 أزرار لكل رسالة"
                className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-border py-2 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-900/20"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                إضافة زر حالة
              </button>
            )}
            {templateForm.buttons.length < 3 && (
              <button
                type="button"
                onClick={addUrlButton}
                title="الحد الأقصى 3 أزرار لكل رسالة — الرابط ممكن يكون متغيّر بـ {{1}}"
                className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-border py-2 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-900/20"
              >
                <LinkIcon className="h-3.5 w-3.5" />
                إضافة زر رابط
              </button>
            )}
            {templateForm.buttons.length < 3 && (
              <button
                type="button"
                onClick={addLinkButton}
                title="الحد الأقصى 3 أزرار لكل رسالة"
                className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-border py-2 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-900/20"
              >
                <GlobeAltIcon className="h-3.5 w-3.5" />
                إضافة زر صفحة العميل
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
