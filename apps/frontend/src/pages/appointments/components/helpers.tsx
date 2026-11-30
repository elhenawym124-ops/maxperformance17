import React from "react";
import {
  ClockIcon,
  CheckIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

export const getStatusIcon = (status: string) => {
  switch (status) {
    case "pending":
      return (
        <ClockIcon className="h-5 w-5 text-warning" />
      );
    case "confirmed":
      return (
        <CheckIcon className="h-5 w-5 text-primary" />
      );
    case "completed":
      return (
        <CheckIcon className="h-5 w-5 text-success" />
      );
    case "cancelled":
      return <XMarkIcon className="h-5 w-5 text-destructive" />;
    case "no_show":
      return (
        <XMarkIcon className="h-5 w-5 text-muted-foreground" />
      );
    default:
      return (
        <ClockIcon className="h-5 w-5 text-muted-foreground" />
      );
  }
};

export const getStatusColor = (status: string) => {
  switch (status) {
    case "pending":
      return "bg-warning/10 text-warning";
    case "confirmed":
      return "bg-primary/10 text-primary";
    case "completed":
      return "bg-success/10 text-success";
    case "cancelled":
      return "bg-destructive/10 text-destructive";
    case "no_show":
      return "bg-muted text-foreground";
    default:
      return "bg-muted text-foreground";
  }
};

export const getStatusText = (status: string) => {
  switch (status) {
    case "pending":
      return "في الانتظار";
    case "confirmed":
      return "مؤكد";
    case "completed":
      return "مكتمل";
    case "cancelled":
      return "ملغي";
    case "no_show":
      return "لم يحضر";
    default:
      return status;
  }
};

export const getTypeText = (type: string) => {
  switch (type) {
    case "consultation":
      return "استشارة";
    case "training":
      return "تدريب";
    case "meeting":
      return "اجتماع";
    case "demo":
      return "عرض توضيحي";
    default:
      return type;
  }
};
