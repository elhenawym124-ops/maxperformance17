import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import CommentService from "../../../services/commentService";
import { Button } from "../../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../../components/ui/dialog";
import { Textarea } from "../../../components/ui/textarea";

const ACTIONS = [
  { key: "hide", labelKey: "filterHide" },
  { key: "delete", labelKey: "filterDelete" },
];

function toLines(value) {
  if (!value) return "";
  return String(value)
    .split(/[\n,،]/)
    .map((word) => word.trim())
    .filter(Boolean)
    .join("\n");
}

export default function PageFilterSettings({ open, onOpenChange, pageId, pageName, companyId }) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [keywords, setKeywords] = useState("");
  const [action, setAction] = useState("hide");
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !pageId) return undefined;
    let cancelled = false;
    setError("");
    setLoading(true);
    CommentService.in(companyId)
      .getPageFilterSettings(pageId)
      .then((response) => {
        if (cancelled) return;
        if (response && response.success === false) {
          throw new Error(response.error || "");
        }
        const data = response?.data || {};
        setEnabled(Boolean(data.autoFilterEnabled));
        setKeywords(toLines(data.negativeKeywords));
        setAction(data.negativeCommentAction === "delete" ? "delete" : "hide");
        setLoaded(true);
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, pageId, companyId]);

  const save = async () => {
    const words = keywords
      .split(/[\n,،]/)
      .map((word) => word.trim())
      .filter(Boolean);
    if (enabled && words.length === 0) {
      setError(t("postsManagement.filterKeywordRequired"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await CommentService.in(companyId).setPageFilterSettings(pageId, {
        autoFilterEnabled: enabled,
        negativeKeywords: words.join("\n"),
        negativeCommentAction: action,
      });
      if (result && result.success === false) {
        throw new Error(result.error || t("postsManagement.settingsSaveFailed"));
      }
      toast.success(t("postsManagement.settingsSaved"));
      onOpenChange(false);
    } catch (saveError) {
      setError(saveError.message);
      toast.error(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm">{t("postsManagement.filterWords")}</DialogTitle>
          {pageName ? <p className="truncate text-[11px] text-muted-foreground">{pageName}</p> : null}
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span id="page-filter-enabled-label" className="text-[12px] font-medium text-foreground">
              {t("postsManagement.filterEnabled")}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-labelledby="page-filter-enabled-label"
              disabled={loading || saving}
              onClick={() => setEnabled((value) => !value)}
              className={`inline-flex h-9 w-11 shrink-0 items-center rounded-full p-1 transition-colors disabled:opacity-50 ${
                enabled ? "justify-end bg-petrol" : "justify-start bg-muted"
              }`}
            >
              <span className="h-4 w-4 rounded-full bg-card shadow" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="page-filter-keywords" className="block text-[11px] font-medium text-foreground">
              {t("postsManagement.filterKeywords")}
            </label>
            <Textarea
              id="page-filter-keywords"
              value={keywords}
              onChange={(event) => setKeywords(event.target.value)}
              rows={4}
              disabled={loading || saving}
              className="text-xs"
            />
          </div>

          <div
            className="grid gap-2 sm:grid-cols-2"
            role="radiogroup"
            aria-label={t("postsManagement.filterAction")}
          >
            {ACTIONS.map(({ key, labelKey }) => {
              const active = action === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setAction(key)}
                  className={`min-h-9 rounded-lg border px-3 text-start text-[12px] font-medium transition-colors ${
                    active ? "border-petrol bg-petrol-tint text-petrol" : "border-border/70 text-foreground hover:bg-muted"
                  }`}
                >
                  {t(`postsManagement.${labelKey}`)}
                </button>
              );
            })}
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" size="md" onClick={() => onOpenChange(false)} disabled={saving}>
            {t("postsManagement.cancel")}
          </Button>
          <Button
            type="button"
            size="md"
            onClick={save}
            disabled={!loaded || saving}
            className="bg-petrol text-on-petrol hover:bg-petrol-hover"
          >
            {saving ? t("postsManagement.saving") : t("postsManagement.saveSettings")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
