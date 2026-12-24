import { useEffect, useState } from "react";
import type { LookupItem } from "@shared/contract";
import { bridge } from "@/lib/desktopTransport";

export interface Mention {
  /** Where the "@" is. */
  start: number;
  query: string;
}

/** The "@…" being typed at the caret. An address like a@b.com is not one. */
export function mentionAt(text: string, caret: number): Mention | null {
  const match = /(?:^|\s)@([^@\n]{0,40})$/.exec(text.slice(0, caret));
  return match ? { start: caret - match[1].length - 1, query: match[1].trim() } : null;
}

const PAUSE_MS = 250;

/** Orders, products and customers for what follows the "@"; null while they are being fetched. */
export function useLookup(query: string | null): LookupItem[] | null {
  const [found, setFound] = useState<{ query: string; items: LookupItem[] } | null>(null);

  useEffect(() => {
    if (!query || query.length < 2) return;
    let current = true;
    const timer = window.setTimeout(async () => {
      const result = await bridge()
        .search.lookup(query)
        .catch(() => null);
      if (current) setFound({ query, items: result?.success ? result.items : [] });
    }, PAUSE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  return found && found.query === query ? found.items : null;
}
