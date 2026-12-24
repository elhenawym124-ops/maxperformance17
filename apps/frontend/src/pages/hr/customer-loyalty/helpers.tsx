import React from "react";
import {
  Star,
  Crown,
  DollarSign,
  Users,
  Gift,
  Medal,
  Gem,
  Trophy,
  Award,
} from "lucide-react";

export const getProgramIcon = (type: string): React.ReactElement => {
  switch (type) {
    case "POINTS":
      return <Star className="w-5 h-5" />;
    case "TIER":
      return <Crown className="w-5 h-5" />;
    case "CASHBACK":
      return <DollarSign className="w-5 h-5" />;
    case "REFERRAL":
      return <Users className="w-5 h-5" />;
    default:
      return <Gift className="w-5 h-5" />;
  }
};

export const getTierIcon = (iconName: string): React.ReactElement => {
  switch (iconName?.toLowerCase()) {
    case "crown":
      return <Crown className="w-6 h-6" />;
    case "medal":
      return <Medal className="w-6 h-6" />;
    case "gem":
      return <Gem className="w-6 h-6" />;
    case "trophy":
      return <Trophy className="w-6 h-6" />;
    default:
      return <Award className="w-6 h-6" />;
  }
};

export const getStatusColor = (status: string): string => {
  switch (status) {
    case "ACTIVE":
      return "bg-success/10 text-success dark:bg-success/15 dark:text-success";
    case "INACTIVE":
      return "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground";
    case "DRAFT":
      return "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning";
    case "SUSPENDED":
      return "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive";
    default:
      return "bg-muted text-foreground";
  }
};

export const getStatusLabel = (status: string): string => {
  switch (status) {
    case "ACTIVE":
      return "نشط";
    case "INACTIVE":
      return "غير نشط";
    case "DRAFT":
      return "مسودة";
    case "SUSPENDED":
      return "معلق";
    default:
      return status;
  }
};
