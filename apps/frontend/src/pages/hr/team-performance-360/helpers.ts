export const getTierColorClass = (tier: string): string => {
  switch (tier) {
    case "TIER_S":
      return "bg-primary/10 text-primary dark:text-primary border-primary/20";
    case "TIER_A":
      return "bg-success/10 text-success dark:text-success border-success/20";
    case "TIER_B":
      return "bg-primary/10 text-primary dark:text-primary border-primary/20";
    case "TIER_C":
      return "bg-warning/10 text-warning dark:text-warning border-warning/20";
    case "TIER_D":
      return "bg-destructive/10 text-destructive dark:text-destructive border-destructive/20";
    default:
      return "/10/10bg-muted text-muted-foreground dark:text-muted-foreground border-border";
  }
};

export const getScoreColor = (score: number, isEvaluated = true): string => {
  if (!isEvaluated) return "text-muted-foreground";
  if (score >= 90) return "text-primary dark:text-primary";
  if (score >= 80) return "text-success dark:text-success";
  if (score >= 70) return "text-primary dark:text-primary";
  if (score >= 60) return "text-warning dark:text-warning";
  return "text-destructive dark:text-destructive";
};
