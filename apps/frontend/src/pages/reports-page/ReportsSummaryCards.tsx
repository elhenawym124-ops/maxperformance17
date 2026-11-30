import React from "react";
import { AlertTriangle, CheckCircle } from "lucide-react";

import { Badge } from "../../components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import { ReportSummary, getStatusColor } from "./types";

interface ReportsSummaryCardsProps {
  summary: ReportSummary;
}

const getStatusIcon = (status: string) => {
  switch (status) {
    case "excellent":
      return <CheckCircle className="w-5 h-5 text-success dark:text-green-400" />;
    case "good":
      return <CheckCircle className="w-5 h-5 text-info dark:text-info" />;
    case "fair":
      return <AlertTriangle className="w-5 h-5 text-warning dark:text-yellow-400" />;
    case "poor":
      return <AlertTriangle className="w-5 h-5 text-destructive dark:text-destructive" />;
    default:
      return <AlertTriangle className="w-5 h-5 text-muted-foreground dark:text-muted-foreground" />;
  }
};

export const ReportsSummaryCards: React.FC<ReportsSummaryCardsProps> = ({ summary }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      <Card className="bg-white dark:bg-gray-800 border-border/70 dark:border-gray-700">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground dark:text-muted-foreground flex items-center">
            {getStatusIcon(summary.status)}
            <span className="mr-2">نقاط الصحة</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold font-mono tabular-nums text-info dark:text-info">
            {summary.healthScore}/100
          </div>
          <Badge className={`mt-1 ${getStatusColor(summary.status)}`}>
            {summary.status === "excellent" && "ممتاز"}
            {summary.status === "good" && "جيد"}
            {summary.status === "fair" && "مقبول"}
            {summary.status === "poor" && "ضعيف"}
          </Badge>
        </CardContent>
      </Card>

      <Card className="bg-white dark:bg-gray-800 border-border/70 dark:border-gray-700">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground dark:text-muted-foreground">
            إجمالي الردود
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold font-mono tabular-nums text-success dark:text-green-400">
            {summary.keyMetrics.totalResponses}
          </div>
          <p className="text-xs font-mono text-muted-foreground dark:text-muted-foreground mt-1">
            معدل النجاح: {summary.keyMetrics.successRate}
          </p>
        </CardContent>
      </Card>

      <Card className="bg-white dark:bg-gray-800 border-border/70 dark:border-gray-700">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground dark:text-muted-foreground">
            وقت الاستجابة
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400">
            {summary.keyMetrics.averageResponseTime}
          </div>
          <p className="text-xs text-muted-foreground dark:text-muted-foreground mt-1">
            متوسط الوقت
          </p>
        </CardContent>
      </Card>

      <Card className="bg-white dark:bg-gray-800 border-border/70 dark:border-gray-700">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground dark:text-muted-foreground">
            التوصيات
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold font-mono tabular-nums text-primary dark:text-purple-400">
            {summary.recommendationsCount}
          </div>
          <p className="text-xs text-muted-foreground dark:text-muted-foreground mt-1">
            توصية متاحة
          </p>
        </CardContent>
      </Card>
    </div>
  );
};
