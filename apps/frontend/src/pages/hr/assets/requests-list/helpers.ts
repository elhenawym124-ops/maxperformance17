export const getAssetRequestBadgeClassName = (status: string): string => {
  const badges: Record<string, string> = {
    PENDING: "bg-warning/10 text-warning",
    APPROVED: "bg-primary/10 text-primary",
    REJECTED: "bg-destructive/10 text-destructive",
    FULFILLED: "bg-success/10 text-success",
    CANCELLED: "bg-muted text-foreground",
  };
  return badges[status] || badges.PENDING;
};

export const getAssetRequestStatusText = (status: string): string => {
  const texts: Record<string, string> = {
    PENDING: "قيد الانتظار",
    APPROVED: "موافق عليه",
    REJECTED: "مرفوض",
    FULFILLED: "تم التنفيذ",
    CANCELLED: "ملغي",
  };
  return texts[status] || status;
};

export const getAssetRequestPriorityBadge = (priority: string): string => {
  const badges: Record<string, string> = {
    LOW: "bg-muted text-foreground",
    NORMAL: "bg-primary/10 text-primary",
    HIGH: "bg-warning/10 text-warning",
    URGENT: "bg-destructive/10 text-destructive",
  };
  return badges[priority] || badges.NORMAL;
};
