export const getLevelBadge = (
  level: number,
): { color: string; label: string } => {
  const colors = [
    "bg-primary text-primary",
    "bg-success text-success",
    "bg-primary text-primary",
    "bg-warning text-warning",
  ];
  const labels = ["مبتدئ", "متوسط", "خبير", "إداري"];
  return {
    color: colors[Math.min(level - 1, colors.length - 1)],
    label: labels[Math.min(level - 1, labels.length - 1)],
  };
};
