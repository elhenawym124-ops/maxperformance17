import { useCallback, useEffect, useState } from 'react';

/** One open conversation. An id of null is a new one with nothing sent yet. */
export interface ChatTab {
  agentId: string;
  id: string | null;
  title: string;
}

const MAX = 8;
export const isTab = (tab: ChatTab, agentId?: string | null, id?: string | null) => tab.agentId === agentId && tab.id === (id ?? null);

function read(key: string): ChatTab[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? (saved as ChatTab[]).filter((tab) => tab?.agentId && tab.id) : [];
  } catch {
    return [];
  }
}

/** Puts a conversation in the strip: where it already is, in place of its agent's empty one, or at the end. */
export function placeTab(tabs: ChatTab[], tab: ChatTab): ChatTab[] {
  const open = tabs.find((other) => isTab(other, tab.agentId, tab.id));
  if (open) return open.title === tab.title ? tabs : tabs.map((other) => (other === open ? tab : other));
  if (tabs.some((other) => isTab(other, tab.agentId, null))) return tabs.map((other) => (isTab(other, tab.agentId, null) ? tab : other));
  return [...tabs, tab].slice(-MAX);
}

/** The conversations kept open across the top, remembered on this computer for this user in this company. */
export function useTabs(scope: string) {
  const key = `agent-studio:tabs:${scope}`;
  const [tabs, setTabs] = useState<ChatTab[]>(() => read(key));
  useEffect(() => localStorage.setItem(key, JSON.stringify(tabs)), [key, tabs]);

  const show = useCallback((tab: ChatTab) => setTabs((prev) => placeTab(prev, tab)), []);
  const close = useCallback((tab: Pick<ChatTab, 'agentId' | 'id'>) => setTabs((prev) => prev.filter((other) => !isTab(other, tab.agentId, tab.id))), []);
  return { tabs, show, close };
}
