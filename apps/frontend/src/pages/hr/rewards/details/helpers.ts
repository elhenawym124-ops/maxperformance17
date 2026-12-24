import { RewardUiStatus } from "../rewardRecordUtils";
import { RewardDetailsRecord } from "./types";

export const REWARD_DETAILS_STATUS_CONFIG: Record<
  RewardUiStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: "قيد الانتظار",
    className: "bg-warning/10 text-warning border-warning",
  },
  APPROVED: {
    label: "معتمد",
    className: "bg-success/10 text-success border-success",
  },
  APPLIED: {
    label: "مطبق",
    className: "bg-primary/10 text-primary border-primary",
  },
  REJECTED: {
    label: "مرفوض",
    className: "bg-destructive/10 text-destructive border-destructive",
  },
  VOIDED: {
    label: "ملغي",
    className: "bg-muted text-foreground border-border",
  },
};

export const formatCalculationDetails = (
  calculationDetails?: string,
): string | null => {
  if (!calculationDetails) return null;
  try {
    return JSON.stringify(JSON.parse(calculationDetails), null, 2);
  } catch {
    return calculationDetails;
  }
};

export const deriveRewardTypeMeta = (reward: RewardDetailsRecord) => ({
  rewardTypeName:
    reward.rewardType?.name || reward.rewardName || "مكافأة مخصصة",
  rewardTypeNameAr: reward.rewardType?.nameAr || null,
  rewardTypeCalculationMethod:
    reward.rewardType?.calculationMethod || "مخصص",
  rewardTypeFrequency: reward.rewardType?.frequency || "حسب السجل",
  rewardTypeDescription:
    reward.rewardType?.description ||
    (!reward.rewardType
      ? "هذه المكافأة لا ترتبط بنوع مكافأة محفوظ، وتم تسجيلها كسجل مخصص."
      : null),
});
