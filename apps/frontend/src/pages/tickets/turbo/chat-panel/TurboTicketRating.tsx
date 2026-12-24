import React from "react";
import { StarIcon as StarOutline } from "@heroicons/react/24/outline";
import { StarIcon as StarSolid } from "@heroicons/react/24/solid";

interface TurboTicketRatingProps {
  score: number | null;
  submitting: boolean;
  onRate: (score: number) => void;
}

export const TurboTicketRating: React.FC<TurboTicketRatingProps> = ({ score, submitting, onRate }) => (
  <div role="group" aria-label="تقييم التذكرة" className="flex items-center">
    {[1, 2, 3, 4, 5].map((s) => {
      const filled = Boolean(score && score >= s);
      const Star = filled ? StarSolid : StarOutline;
      return (
        <button
          key={s}
          type="button"
          disabled={submitting}
          onClick={() => onRate(s)}
          aria-label={`${s} من 5`}
          className="grid size-8 place-items-center rounded-lg transition hover:bg-muted active:scale-[0.97] disabled:opacity-50"
        >
          <Star className={`size-4 ${filled ? "text-warning" : "text-muted-foreground"}`} />
        </button>
      );
    })}
  </div>
);
