import React from "react";
import { PhotoIcon } from "@heroicons/react/24/outline";
import FieldHint from "./FieldHint";
import type { TemplateFormState, TemplateScopeConfig, TemplateSlot } from "../types";

export interface TemplateHeaderMediaProps {
  dialogSlot: TemplateSlot;
  templateForm: TemplateFormState;
  setTemplateForm: React.Dispatch<React.SetStateAction<TemplateFormState>>;
  headerUploading: boolean;
  uploadHeaderMedia: (file: File) => void;
  config: TemplateScopeConfig;
}

export default function TemplateHeaderMedia({
  dialogSlot,
  templateForm,
  setTemplateForm,
  headerUploading,
  uploadHeaderMedia,
  config,
}: TemplateHeaderMediaProps) {
  if (dialogSlot !== "meta") return null;

  return (
    <div className="mb-3 space-y-1">
      <label className="flex items-center gap-1 text-xs font-medium text-foreground dark:text-muted-foreground">
        صورة الرأس (HEADER)
        <FieldHint text="اختياري - ترفع لميتا كـ IMAGE header وتستخدم عينة للموافقة" />
      </label>
      <div className="flex items-center gap-2">
        {templateForm.headerMediaHandle ? (
          <div className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 dark:border-slate-700 dark:bg-slate-800">
            <PhotoIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex-1 truncate text-xs text-muted-foreground dark:text-muted-foreground" dir="ltr">
              {templateForm.headerMediaName || templateForm.headerMediaHandle}
            </span>
            <button
              type="button"
              onClick={() => setTemplateForm((p) => ({ ...p, headerMediaHandle: "", headerMediaName: "", headerFallbackMediaUrl: "" }))}
              className="shrink-0 text-[11px] font-medium text-destructive hover:text-destructive"
            >
              إزالة
            </button>
          </div>
        ) : (
          <div className="flex h-10 flex-1 items-center gap-2">
            <label className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 text-xs font-medium text-muted-foreground hover:bg-muted dark:border-slate-600 dark:bg-slate-800/60 dark:text-muted-foreground">
              <PhotoIcon className="size-4" />
              {headerUploading ? "جاري الرفع إلى ميتا..." : "اختر صورة للرأس"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={headerUploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadHeaderMedia(file);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        )}
      </div>
      {config.features.enableHeaderProductImage && (
        <label
          className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 px-3 py-2 dark:border-slate-700"
          title="كل رسالة هتتبعت بصورة أول منتج في الطلب (متغيرة لكل طلب)"
        >
          <input
            type="checkbox"
            checked={templateForm.headerUsesOrderProduct}
            onChange={(e) => setTemplateForm((p) => ({ ...p, headerUsesOrderProduct: e.target.checked }))}
            className="size-4 accent-indigo-600"
          />
          <span className="text-[11px] font-medium text-foreground dark:text-muted-foreground">
            استخدم صورة المنتج من الطلب وقت الإرسال
          </span>
        </label>
      )}
    </div>
  );
}
