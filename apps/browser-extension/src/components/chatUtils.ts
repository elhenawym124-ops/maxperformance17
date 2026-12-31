import { Shortcut } from '../types/extension';

export interface SiteRetry {
  text?: string;
  messageId?: string;
}

/** Builds the "/" menu items: saved shortcuts first, then the current agent's suggested prompts. */
export function buildSlashItems(shortcuts: Shortcut[], agentPrompts: string[], query: string) {
  const q = query.trim().toLowerCase();
  const items = [
    ...shortcuts.map((s) => ({ id: s.id, label: s.name, prompt: s.prompt, group: 'اختصاراتك' })),
    ...agentPrompts.map((p, i) => ({ id: `agent_${i}`, label: p.length > 34 ? `${p.slice(0, 34)}…` : p, prompt: p, group: 'مقترحات الوكيل' })),
  ];
  return q ? items.filter((it) => it.label.toLowerCase().includes(q) || it.prompt.toLowerCase().includes(q)) : items;
}

export function slashQuery(text: string): string | null {
  if (!text.startsWith('/')) return null;
  const end = text.indexOf(' ');
  return (end === -1 ? text.slice(1) : text.slice(1, end)).toLowerCase();
}
