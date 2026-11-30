import React from "react";
import { TrendingUp } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import { DailyReport } from "./types";

interface ReportsPerformanceCardProps {
  performance: DailyReport["performance"];
}

export const ReportsPerformanceCard: React.FC<ReportsPerformanceCardProps> = ({
  performance,
}) => {
  return (
    <Card className="bg-white dark:bg-gray-800 border-border/70 dark:border-gray-700">
      <CardHeader>
        <CardTitle className="flex items-center space-x-2 space-x-reverse text-foreground dark:text-white">
          <TrendingUp className="w-5 h-5 text-info dark:text-info" />
          <span>ملخص الأداء</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground dark:text-muted-foreground">
              معدل النجاح:
            </span>
            <span className="font-medium font-mono tabular-nums text-success dark:text-green-400">
              {performance.successRate}%
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground dark:text-muted-foreground">
              معدل الأخطاء:
            </span>
            <span className="font-medium font-mono tabular-nums text-destructive dark:text-destructive">
              {performance.errorRate}%
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground dark:text-muted-foreground">
              الردود البطيئة:
            </span>
            <span className="font-medium font-mono tabular-nums text-warning dark:text-yellow-400">
              {performance.slowRate}%
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground dark:text-muted-foreground">
              الردود الفارغة:
            </span>
            <span className="font-medium font-mono tabular-nums text-muted-foreground dark:text-muted-foreground">
              {performance.emptyRate}%
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
