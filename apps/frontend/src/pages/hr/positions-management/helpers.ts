export const getLevelBadge = (
  level: number,
): { color: string; label: string } => {
  const colors = [
    "bg-primary/10 text-primary",
    "bg-success/10 text-success",
    "bg-primary/10 text-primary",
    "bg-warning/10 text-warning",
  ];
  const labels = ["مبتدئ", "متوسط", "خبير", "إداري"];
  return {
    color: colors[Math.min(level - 1, colors.length - 1)],
    label: labels[Math.min(level - 1, labels.length - 1)],
  };
};
