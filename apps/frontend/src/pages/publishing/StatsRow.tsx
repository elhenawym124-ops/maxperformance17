import type { SocialStats } from "../../services/socialPublishingService";
import { platformLabel } from "./publishingUtils";

interface StatsRowProps {
  stats: SocialStats | null;
}

export default function StatsRow({ stats }: StatsRowProps) {
  const cards = [
    { label: "إجمالي", value: stats?.total ?? 0, tone: "text-foreground" },
    { label: "مجدول", value: stats?.scheduled ?? 0, tone: "text-persimmon" },
    { label: "منشور", value: stats?.published ?? 0, tone: "text-success" },
    { label: "فشل", value: stats?.failed ?? 0, tone: "text-destructive" },
  ];

  const byPlatform = stats?.byPlatform ?? [];

  return (
    <section className="border-t border-border/70">
      <div className="grid grid-cols-4">
        {cards.map((card, index) => (
          <div
            key={card.label}
            className={`px-2 py-3 text-center ${index > 0 ? "border-s border-border/70" : ""}`}
          >
            <div
              className={`font-mono text-lg font-semibold tabular-nums leading-none ${card.tone}`}
            >
              {card.value}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {card.label}
            </div>
          </div>
        ))}
      </div>
      {byPlatform.length > 0 && (
        <div className="flex items-center gap-3 overflow-x-auto border-t border-border/70 px-4 py-2 text-[11px] text-muted-foreground scrollbar-none">
          {byPlatform.map((row) => (
            <span
              key={row.platform}
              className="inline-flex shrink-0 items-center gap-1.5"
            >
              <span>{platformLabel(row.platform)}</span>
              <span className="font-mono tabular-nums text-foreground">
                {row.published}/{row.count}
              </span>
              {row.failed > 0 && (
                <span className="font-mono tabular-nums text-destructive">
                  {row.failed}
                </span>
              )}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
