/** Persistent per-company/user catalog of artifacts produced across all agent conversations. */
export type LibraryArtifactKind = 'table' | 'card' | 'image' | 'html' | 'video';

export interface LibraryArtifact {
  id: string;
  kind: LibraryArtifactKind;
  title: string;
  agentId: string;
  agentName: string;
  sessionId?: string | null;
  createdAt: string;
  csv?: string;
  previewText?: string;
  imageUrl?: string;
  html?: string;
  videoUrl?: string;
}

const MAX_ITEMS = 120;
const keyOf = (scope: string) => `agent-studio:library:${scope}`;
const listeners = new Set<() => void>();

export function listLibraryArtifacts(scope: string): LibraryArtifact[] {
  try {
    const raw = localStorage.getItem(keyOf(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function upsertLibraryArtifacts(scope: string, incoming: LibraryArtifact[]): void {
  if (!scope || !incoming.length) return;
  const current = listLibraryArtifacts(scope);
  const byId = new Map<string, LibraryArtifact>();
  for (const item of incoming) {
    // Skip oversized inline base64 data (> 350 KB) so localStorage never overflows.
    const safeItem =
      item.imageUrl && item.imageUrl.length > 350_000
        ? { ...item, imageUrl: undefined, previewText: item.previewText || item.title }
        : item;
    byId.set(safeItem.id, safeItem);
  }
  for (const existing of current) {
    if (!byId.has(existing.id)) byId.set(existing.id, existing);
  }
  const merged = [...byId.values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_ITEMS);
  try {
    localStorage.setItem(keyOf(scope), JSON.stringify(merged));
    listeners.forEach((fn) => fn());
  } catch {
    // storage quota exceeded — keep trimmed list without images
    try {
      const lean = merged.slice(0, 60).map((item) => ({ ...item, imageUrl: undefined }));
      localStorage.setItem(keyOf(scope), JSON.stringify(lean));
      listeners.forEach((fn) => fn());
    } catch {
      /* ignore */
    }
  }
}

export function removeLibraryArtifact(scope: string, id: string): void {
  const next = listLibraryArtifacts(scope).filter((item) => item.id !== id);
  try {
    localStorage.setItem(keyOf(scope), JSON.stringify(next));
    listeners.forEach((fn) => fn());
  } catch {
    /* ignore */
  }
}

export function subscribeLibrary(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Wraps agent-generated HTML in a zero-network interactive sandbox (tabs/filters/charts work safely offline). */
export function sealInteractiveHtml(html: string): string {
  const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:";
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:16px;background:#ffffff;color:#1b2624;line-height:1.6}</style></head><body>${html}</body></html>`;
}
