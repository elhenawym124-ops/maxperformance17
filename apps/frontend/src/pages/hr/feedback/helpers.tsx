import React from "react";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Clock } from "lucide-react";

export const getTypeLabel = (type: string): string => {
  const typeMap: Record<string, string> = {
    PEER: "زميل",
    MANAGER: "مدير",
    SUBORDINATE: "مرؤوس",
    SELF: "ذاتي",
    GENERAL: "عام",
    OTHER: "آخر",
  };
  return typeMap[type] || type;
};

export const getTypeColor = (type: string): string => {
  const colorMap: Record<string, string> = {
    PEER: "bg-primary text-primary border-primary dark:bg-primary/30 dark:text-primary dark:border-primary",
    MANAGER:
      "bg-primary text-primary border-primary dark:bg-primary/30 dark:text-primary dark:border-primary",
    SUBORDINATE:
      "bg-success text-success border-success dark:bg-success/30 dark:text-success dark:border-success",
    SELF: "bg-warning text-warning border-warning dark:bg-warning/30 dark:text-warning dark:border-warning",
    GENERAL:
      "bg-muted text-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border",
  };
  return (
    colorMap[type] ||
    "bg-muted text-foreground border-border dark:bg-muted"
  );
};

export const getStatusBadge = (status: string): React.ReactNode => {
  switch (status) {
    case "RESOLVED":
      return (
        <Badge className="bg-success text-success border-success dark:bg-success/30 dark:text-success">
          <CheckCircle2 className="h-3 w-3 ms-1" />
          تم الرد
        </Badge>
      );
    default:
      return (
        <Badge className="bg-warning text-warning border-warning dark:bg-warning/30 dark:text-warning">
          <Clock className="h-3 w-3 ms-1" />
          قيد الانتظار
        </Badge>
      );
  }
};
