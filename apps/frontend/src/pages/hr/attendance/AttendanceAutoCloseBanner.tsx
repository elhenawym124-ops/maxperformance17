import React from "react";
import { AlertCircle } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AutoCloseSummary, AutoCloseReviewStatus } from "./types";

interface AttendanceAutoCloseBannerProps {
  autoCloseSummary: AutoCloseSummary;
  autoClosedOnly: boolean;
  setAutoClosedOnly: (val: boolean) => void;
  setAutoCloseReviewStatus: (val: "ALL" | AutoCloseReviewStatus) => void;
  setPagination: React.Dispatch<React.SetStateAction<any>>;
}

export const AttendanceAutoCloseBanner: React.FC<AttendanceAutoCloseBannerProps> = ({
  autoCloseSummary,
  autoClosedOnly,
  setAutoClosedOnly,
  setAutoCloseReviewStatus,
  setPagination,
}) => {
  return (
    <Card className="border-warning bg-gradient-to-l from-warning/10 via-white to-white dark:from-warning/20 dark:via-gray-800 dark:to-gray-800 dark:border-warning/30">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-warning" />
          مراجعة الإغلاق التلقائي
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "إجمالي مغلق تلقائيًا", value: autoCloseSummary.total, accent: "text-warning bg-warning/10 dark:text-warning" },
            { label: "بانتظار المراجعة", value: autoCloseSummary.pending, accent: "text-warning bg-warning/10 dark:text-warning" },
            { label: "تمت المراجعة", value: autoCloseSummary.reviewed, accent: "text-info bg-info/10 dark:text-info" },
            { label: "تم التعديل", value: autoCloseSummary.adjusted, accent: "text-success bg-success/10 dark:text-success" },
            { label: "اعتماد كما هو", value: autoCloseSummary.dismissed, accent: "text-foreground bg-muted dark:bg-muted dark:text-muted-foreground" },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-border dark:border-border bg-card p-4 shadow-sm">
              <div className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${item.accent}`}>
                {item.label}
              </div>
              <div className="mt-3 text-3xl font-black text-foreground font-mono tabular-nums">
                {item.value || 0}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            variant={autoClosedOnly ? "default" : "outline"}
            onClick={() => {
              setAutoClosedOnly(true);
              setPagination((p: any) => ({ ...p, page: 1 }));
            }}
            className={autoClosedOnly ? "bg-warning hover:bg-warning" : ""}
          >
            السجلات المغلقة تلقائيًا
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setAutoClosedOnly(true);
              setAutoCloseReviewStatus("PENDING");
              setPagination((p: any) => ({ ...p, page: 1 }));
            }}
          >
            السجلات المنتظرة
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setAutoClosedOnly(false);
              setAutoCloseReviewStatus("ALL");
              setPagination((p: any) => ({ ...p, page: 1 }));
            }}
          >
            عرض كل السجلات
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
