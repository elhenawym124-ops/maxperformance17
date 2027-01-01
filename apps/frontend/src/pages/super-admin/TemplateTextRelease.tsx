import React, { useState } from "react";
import { RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { apiClient } from "../../services/apiClient";

export type TextStage = "test" | "some" | "all" | "back";
export interface TextRelease {
  stage: TextStage;
  since: string;
  next_at: string | null;
  changed: string[];
  previous: Record<string, string>;
  /** Taken back earlier: everyone stays on the old text of these. */
  held?: string[];
}

const STAGE_TEXT: Record<TextStage, string> = {
  test: "نص جديد عند شركات الاختبار",
  some: "نص جديد عند ربع الشركات",
  all: "النص الجديد عند كل الشركات",
  back: "كل الشركات على النص السابق",
};
const NEXT_TEXT: Partial<Record<TextStage, string>> = { test: "ربع الشركات", some: "كل الشركات" };
export const STAGE_BADGE: Partial<Record<TextStage, string>> = { test: "نص جديد: اختبار", some: "نص جديد: ربع الشركات", back: "نص سابق" };

const when = (iso: string) =>
  new Date(iso).toLocaleString("ar-EG", { weekday: "long", hour: "numeric", minute: "2-digit" });

/** Lines only one of the two texts has: enough to recognise the change. */
export const changedLines = (before = "", after = "") => {
  const lines = (text: string) => text.split(/\r?\n/).filter((line) => line.trim());
  const [old, now] = [lines(before), lines(after)];
  return {
    removed: old.filter((line) => !now.includes(line)),
    added: now.filter((line) => !old.includes(line)),
  };
};

interface Props {
  slug: string;
  release: TextRelease;
  newest: Record<string, any>;
  labels: Record<string, string>;
  onMoved: () => void;
}

/** How far the last change of the template's texts got, and the two ways to end it. */
export const TemplateTextRelease: React.FC<Props> = ({ slug, release, newest, labels, onMoved }) => {
  const [action, setAction] = useState<"publish" | "take_back" | null>(null);
  const [saving, setSaving] = useState(false);
  const next = NEXT_TEXT[release.stage];

  const move = async () => {
    setSaving(true);
    try {
      const { data } = await apiClient.post<any>(`/super-admin/agents/${slug}/text-release`, { action });
      toast.success(data.message);
      setAction(null);
      onMoved();
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "فشل تغيير النص");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-2 text-xs shrink-0">
      <span className="font-semibold text-foreground">{STAGE_TEXT[release.stage]}</span>
      {next && release.next_at && (
        <span className="text-muted-foreground">{next}: {when(release.next_at)}</span>
      )}
      {release.changed.map((field) => <Badge key={field} variant="outline">{labels[field] || field}</Badge>)}
      {!!release.held?.length && (
        <span className="text-warning">على النص السابق: {release.held.map((field) => labels[field] || field).join("، ")}</span>
      )}
      <div className="flex items-center gap-1 ms-auto">
        {release.stage !== "all" && (
          <Button variant="ghost" size="sm" onClick={() => setAction("publish")}>
            <Send className="size-3.5" /> نشر الجديد للكل
          </Button>
        )}
        {release.stage !== "back" && (
          <Button variant="ghost" size="sm" onClick={() => setAction("take_back")}>
            <RotateCcw className="size-3.5" /> رجوع للنص السابق
          </Button>
        )}
      </div>

      <Dialog open={action !== null} onOpenChange={(open) => !open && setAction(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{action === "publish" ? "نشر النص الجديد لكل الشركات؟" : "رجوع كل الشركات للنص السابق؟"}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[50vh] overflow-auto divide-y divide-border/70">
            {release.changed.map((field) => {
              const { removed, added } = changedLines(release.previous[field], newest[field] || "");
              return (
                <div key={field} className="py-2 space-y-1 text-xs leading-relaxed">
                  <p className="font-semibold text-foreground">{labels[field] || field}</p>
                  {removed.map((line, i) => <p key={`r${i}`} className="text-destructive line-through break-words" dir="auto">{line}</p>)}
                  {added.map((line, i) => <p key={`a${i}`} className="text-success break-words" dir="auto">{line}</p>)}
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)} disabled={saving}>إلغاء</Button>
            <Button variant={action === "publish" ? "default" : "destructive"} onClick={move} disabled={saving}>
              {action === "publish" ? "نشر للكل" : "رجوع للسابق"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
