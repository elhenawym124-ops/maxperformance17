import React from "react";
import { DollarSign, Calendar, Check, TrendingUp } from "lucide-react";
import { Card, CardContent } from "../../../components/ui/card";
import { formatCurrency } from "./helpers";
import type { AdvanceStats } from "./types";

interface AdvancesStatsGridProps {
  stats: AdvanceStats;
}

export const AdvancesStatsGrid: React.FC<AdvancesStatsGridProps> = ({
  stats,
}) => {
  const cards = [
    {
      title: "إجمالي الطلبات",
      value: stats.total.toString(),
      icon: <DollarSign className="h-7 w-7" />,
      tint: "bg-info/10",
      accent: "bg-info",
      text: "text-foreground",
    },
    {
      title: "بانتظار الموافقة",
      value: stats.pending.toString(),
      icon: <Calendar className="h-7 w-7" />,
      tint: "bg-warning/10",
      accent: "bg-warning",
      text: "text-foreground",
    },
    {
      title: "معتمد",
      value: stats.approved.toString(),
      icon: <Check className="h-7 w-7" />,
      tint: "bg-success/10",
      accent: "bg-success",
      text: "text-foreground",
    },
    {
      title: "إجمالي المبالغ",
      value: formatCurrency(stats.totalAmount),
      icon: <TrendingUp className="h-7 w-7" />,
      tint: "bg-primary/10",
      accent: "bg-info",
      text: "text-foreground",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
      {cards.map((card) => (
        <Card
          key={card.title}
          className="relative overflow-hidden border border-border/70 bg-card shadow-sm rounded-xl"
        >
          <div className={`absolute inset-0 bg-gradient-to-br ${card.tint}`} />
          <div className="absolute inset-0 bg-card/30 pointer-events-none" />
          <CardContent className="relative p-5 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs text-foreground dark:text-muted-foreground uppercase tracking-wider font-medium">
                {card.title}
              </p>
              <h3
                className={`text-2xl sm:text-3xl font-black tracking-tight ${card.text} font-mono tabular-nums`}
              >
                {card.value}
              </h3>
            </div>
            <div
              className={`h-11 w-11 rounded-xl ${card.accent} bg-opacity-90 text-white shadow-sm flex items-center justify-center shrink-0`}
            >
              {card.icon}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
