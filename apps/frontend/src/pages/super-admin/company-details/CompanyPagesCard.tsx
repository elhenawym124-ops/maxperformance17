import { useState } from "react";
import { Globe } from "lucide-react";
import type { FacebookPage } from "./companyDetailsTypes";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/card";
import { Skeleton } from "../../../components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription } from "../../../components/ui/alert-dialog";
import { EmptyState } from "./EmptyState";
import { formatDate, formatNumber, getStatusMeta } from "./helpers";

function getPageState(page: FacebookPage): "CONNECTED" | "DISCONNECTED" | "EXPIRED" {
  if (page.status.toUpperCase() === "DISCONNECTED") return "DISCONNECTED";
  return page.disconnectedAt ? "EXPIRED" : "CONNECTED";
}

export function CompanyPagesCard({ pages, loading, onDetach }: {
  pages: FacebookPage[];
  loading: boolean;
  onDetach: (pageId: string) => Promise<boolean>;
}) {
  const [target, setTarget] = useState<FacebookPage | null>(null);
  const [saving, setSaving] = useState(false);

  const confirmDetach = async () => {
    if (!target) return;
    setSaving(true);
    const done = await onDetach(target.pageId);
    setSaving(false);
    if (done) setTarget(null);
  };

  return (
    <Card className="rounded-xl border">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-black">قنوات الربط</CardTitle>
          <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs tabular-nums">
            {formatNumber(pages.length)} صفحة
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          [...Array(2)].map((_, index) => <Skeleton key={index} className="h-16 rounded-lg" />)
        ) : pages.length ? (
          <div className="divide-y divide-border/20">
            {pages.map((page) => {
              const state = getPageState(page);
              const meta = getStatusMeta("channel", state);
              return (
                <div key={page.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-sm font-bold text-foreground">{page.pageName || page.pageId}</p>
                    <p className="font-mono text-xs tabular-nums text-muted-foreground">{page.pageId}</p>
                    <p className="text-[11px] text-muted-foreground">متصلة منذ: {formatDate(page.connectedAt || page.createdAt)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline" className={`rounded-full px-2 py-0.5 text-[11px] ${meta.className}`}>
                      {meta.label}
                    </Badge>
                    {state !== "DISCONNECTED" && (
                      <Button variant="outline" size="sm" className="h-7 text-xs"
                        aria-label={`فصل صفحة ${page.pageName || page.pageId}`} onClick={() => setTarget(page)}
                      >
                        فصل
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState message="لا توجد صفحات فيسبوك مربوطة بهذه الشركة." icon={Globe} />
        )}
      </CardContent>

      <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open && !saving) setTarget(null); }}>
        <AlertDialogContent className="rounded-xl">
          <AlertDialogHeader>
            <AlertDialogTitle>فصل «{target?.pageName || target?.pageId}»</AlertDialogTitle>
            <AlertDialogDescription>
              ستتوقف رسائل الصفحة عند هذه الشركة، ويمكن بعدها ربطها بشركة أخرى.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl" disabled={saving}>إلغاء</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={saving} onClick={(event) => { event.preventDefault(); void confirmDetach(); }}
            >
              {saving ? "جاري الفصل..." : "فصل الصفحة"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
