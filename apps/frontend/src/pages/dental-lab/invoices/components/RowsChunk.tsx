import { useEffect, useRef, useState, type ReactNode } from "react";

const canWatch = () => typeof IntersectionObserver !== "undefined";

/** The ancestor the page scrolls in, or null when that is the window itself. */
const scrollerOf = (el: Element): Element | null => {
  for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
    if (up.scrollHeight > up.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
  }
  return null;
};

interface RowsChunkProps {
  count: number;
  startsDrawn: boolean;
  children: () => ReactNode;
}

/**
 * Part of a long table, drawn only while it is near the screen; its place is kept otherwise.
 * With two thousand rows on the page, anything that opens above them took seconds to show.
 */
export function RowsChunk({ count, startsDrawn, children }: RowsChunkProps) {
  const ref = useRef<HTMLTableSectionElement>(null);
  const [{ drawn, rowHeight }, setState] = useState({ drawn: startsDrawn || !canWatch(), rowHeight: 61 });

  useEffect(() => {
    const body = ref.current;
    if (!body || !canWatch()) return;
    const watcher = new IntersectionObserver(
      (changes) => {
        const { isIntersecting, boundingClientRect } = changes[changes.length - 1]!;
        setState({ drawn: isIntersecting, rowHeight: boundingClientRect.height / count });
      },
      { root: scrollerOf(body), rootMargin: "800px 0px" }
    );
    watcher.observe(body);
    return () => watcher.disconnect();
  }, [count]);

  return (
    <tbody ref={ref} className="divide-y not-last:border-b dark:divide-border dark:border-border">
      {drawn ? (
        children()
      ) : (
        <tr aria-hidden>
          <td colSpan={12} className="p-0" style={{ height: rowHeight * count }} />
        </tr>
      )}
    </tbody>
  );
}
