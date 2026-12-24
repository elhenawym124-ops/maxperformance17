export const getPriorityColor = (priority: string) => {
  switch (priority?.toLowerCase()) {
    case "urgent":
      return "bg-destructive/10 dark:bg-destructive/15 text-destructive dark:text-destructive";
    case "high":
      return "bg-warning/10 dark:bg-warning/15 text-warning dark:text-warning";
    case "medium":
      return "bg-warning/10 dark:bg-warning/15 text-warning dark:text-warning";
    case "low":
      return "bg-success/10 dark:bg-success/15 text-success dark:text-success";
    default:
      return "bg-muted text-foreground dark:text-muted-foreground";
  }
};

export const getPriorityText = (priority: string) => {
  switch (priority?.toLowerCase()) {
    case "urgent":
      return "عاجل";
    case "high":
      return "عالي";
    case "medium":
      return "متوسط";
    case "low":
      return "منخفض";
    default:
      return priority;
  }
};
