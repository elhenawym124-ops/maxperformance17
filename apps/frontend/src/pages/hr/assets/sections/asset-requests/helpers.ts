import { AssetRequestRecord, AssetRequestStatus } from "./types";

export const ASSET_REQUEST_TYPES = [
  "حاسوب محمول (Laptop)",
  "هاتف ذكي (Mobile)",
  "شاشة (Monitor)",
  "كرسي مكتبي",
  "أدوات قرطاسية",
] as const;

export const ASSET_REQUEST_PRIORITIES = [
  { key: "NORMAL", label: "عادية" },
  { key: "HIGH", label: "عالية" },
  { key: "URGENT", label: "عاجل" },
] as const;

export const getAssetRequestStatusColor = (
  status: AssetRequestStatus,
): string => {
  switch (status) {
    case "PENDING":
      return "bg-warning/10 text-warning border-warning";
    case "APPROVED":
      return "bg-primary/10 text-primary border-primary";
    case "REJECTED":
      return "bg-destructive/10 text-destructive border-destructive";
    case "FULFILLED":
      return "bg-success/10 text-success border-success";
    default:
      return "bg-muted text-foreground border-border";
  }
};

export const getAssetRequestStatusText = (
  status: AssetRequestStatus,
): string => {
  switch (status) {
    case "PENDING":
      return "قيد الانتظار";
    case "APPROVED":
      return "تمت الموافقة";
    case "REJECTED":
      return "مرفوض";
    case "FULFILLED":
      return "تم التسليم";
    case "CANCELLED":
      return "ملغى";
  }
};

export const enrichAssetRequestRecord = (
  req: AssetRequestRecord,
): AssetRequestRecord => ({
  ...req,
  requesterName:
    req.requester?.firstName || req.requester?.lastName
      ? `${req.requester?.firstName || ""} ${req.requester?.lastName || ""}`.trim()
      : req.requester?.employeeNumber || req.requestedBy,
});
