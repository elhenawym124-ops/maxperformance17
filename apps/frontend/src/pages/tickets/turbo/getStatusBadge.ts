/** شارة حالة التذكرة (نص + أصناف) — مصدر واحد للتذاكر والقوائم */
export const getStatusBadge = (status: unknown): { label: string; className: string } => {
  let val = "";
  let label = "";

  if (status && typeof status === "object") {
    const s = status as { value?: string; label?: string };
    val = String(s.value || "").toLowerCase().trim();
    label = s.label || "";
  } else if (status !== undefined && status !== null) {
    val = String(status).toLowerCase().trim();
  }

  if (val === "0" || val === "open" || val === "new") {
    return {
      label: label || "جديدة",
      className: "bg-warning/20 text-foreground border border-warning/40",
    };
  }
  if (val === "3" || val === "on_hold" || val === "hold" || val === "pending") {
    return {
      label: label || "معلقة",
      className: "bg-primary/10 text-primary border border-primary/20",
    };
  }
  if (val === "1" || val === "in_progress" || val === "processing") {
    return {
      label: label || "قيد المعالجة",
      className: "bg-info/10 text-info border border-info/20",
    };
  }
  if (val === "2" || val === "closed" || val === "resolved" || val === "solved") {
    return {
      label: label || "مغلقة",
      className: "bg-success/10 text-success border border-success/20",
    };
  }

  if (label) {
    return {
      label,
      className: "bg-muted text-muted-foreground border border-border",
    };
  }

  return {
    label: "غير محدد",
    className: "bg-muted text-muted-foreground border border-border",
  };
};
