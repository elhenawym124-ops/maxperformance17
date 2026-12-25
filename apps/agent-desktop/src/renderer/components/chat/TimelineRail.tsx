import React, { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

export interface TimelineRailProps {
  /** The questions asked in this conversation, in order. */
  questions: Array<{ id: string; text: string }>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}

const turnOf = (scroller: HTMLElement | null, id: string) => scroller?.querySelector<HTMLElement>(`[data-turn="${CSS.escape(id)}"]`);

/** A tick for every question, to jump between them. Shown once there are enough to get lost in. */
export const TimelineRail: React.FC<TimelineRailProps> = ({ questions, scrollRef }) => {
  const [currentId, setCurrentId] = useState<string | null>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const sync = () => {
      const top = scroller.getBoundingClientRect().top + 80;
      const passed = questions.filter(({ id }) => (turnOf(scroller, id)?.getBoundingClientRect().top ?? Infinity) <= top);
      setCurrentId((passed[passed.length - 1] ?? questions[0])?.id ?? null);
    };
    sync();
    scroller.addEventListener("scroll", sync, { passive: true });
    return () => scroller.removeEventListener("scroll", sync);
  }, [questions, scrollRef]);

  if (questions.length < 3) return null;
  return (
    <nav aria-label="أسئلة المحادثة" className="absolute end-3 top-1/2 z-10 max-h-[70%] -translate-y-1/2 overflow-y-auto [scrollbar-width:none]">
      {questions.map(({ id, text }) => (
        <button
          key={id}
          type="button"
          title={text.slice(0, 160)}
          aria-label={text.slice(0, 80)}
          aria-current={id === currentId ? "location" : undefined}
          onClick={() => turnOf(scrollRef.current, id)?.scrollIntoView({ block: "start", behavior: "smooth" })}
          className="group flex h-3 w-7 items-center justify-end cursor-pointer"
        >
          <span
            className={cn(
              "h-0.5 rounded-full transition-[width,background-color] group-hover:w-6 group-hover:bg-petrol",
              id === currentId ? "w-5 bg-petrol" : "w-3 bg-muted-foreground/40",
            )}
          />
        </button>
      ))}
    </nav>
  );
};
