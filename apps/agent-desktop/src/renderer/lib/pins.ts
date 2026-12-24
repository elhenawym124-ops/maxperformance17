import { useCallback, useEffect, useState } from 'react';

export interface PinnedChat {
  agentId: string;
  id: string;
  title: string;
}

/** Conversations this user keeps at the top of the sidebar, on this computer. */
export function usePins(userId: string) {
  const key = `agent-studio:pins:${userId}`;
  const [pins, setPins] = useState<PinnedChat[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || '[]') as PinnedChat[];
    } catch {
      return [];
    }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(pins)), [key, pins]);

  const toggle = useCallback(
    (chat: PinnedChat) =>
      setPins((prev) => (prev.some((pin) => pin.id === chat.id) ? prev.filter((pin) => pin.id !== chat.id) : [...prev, chat])),
    [],
  );
  const rename = useCallback(
    (id: string, title: string) => setPins((prev) => prev.map((pin) => (pin.id === id ? { ...pin, title } : pin))),
    [],
  );
  const remove = useCallback((id: string) => setPins((prev) => prev.filter((pin) => pin.id !== id)), []);

  return { pins, toggle, rename, remove };
}
