export const ASSET_STATUS_STYLES: Record<string, string> = {
  AVAILABLE:
    "bg-success text-success dark:bg-success/40 dark:text-success border border-success dark:border-success/50",
  IN_USE:
    "bg-primary text-primary dark:bg-primary/40 dark:text-primary border border-primary dark:border-primary/50",
  MAINTENANCE:
    "bg-warning text-warning dark:bg-warning/40 dark:text-warning border border-warning dark:border-warning/50",
  RETIRED:
    "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground border border-border",
  LOST: "bg-destructive text-destructive dark:bg-destructive/40 dark:text-destructive border border-destructive dark:border-destructive/50",
  RESERVED:
    "bg-primary text-primary dark:bg-primary/40 dark:text-primary border border-primary dark:border-primary/50",
};

export const ASSET_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: "متاح",
  IN_USE: "في الاستخدام",
  MAINTENANCE: "في الصيانة",
  RETIRED: "تالف/مكهن",
  LOST: "مفقود",
  RESERVED: "محجوز",
};

export const BULK_STATUS_OPTIONS = [
  { key: "AVAILABLE", label: "متاح", dot: "bg-success" },
  { key: "MAINTENANCE", label: "صيانة", dot: "bg-warning" },
  { key: "RETIRED", label: "تكهين", dot: "bg-muted" },
  { key: "LOST", label: "مفقود", dot: "bg-destructive" },
] as const;

export const getAssetStatusClassName = (status: string): string =>
  ASSET_STATUS_STYLES[status] || "bg-muted";

export const getAssetStatusLabel = (status: string): string =>
  ASSET_STATUS_LABELS[status] || status;
