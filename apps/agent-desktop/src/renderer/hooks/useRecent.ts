import { useCallback, useEffect, useState } from 'react';
import type { RecentChat } from '@shared/contract';
import { bridge } from '@/lib/desktopTransport';

/** The latest conversations with every agent. Null until the server answers, and on one too old to say. */
export function useRecent() {
  const [chats, setChats] = useState<RecentChat[] | null>(null);
  const refresh = useCallback(async () => {
    const result = await bridge().agents.recentChats();
    if (result.success) setChats(result.chats);
  }, []);
  useEffect(() => {
    void refresh();
    const again = () => void refresh();
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [refresh]);
  return { chats, refresh };
}
