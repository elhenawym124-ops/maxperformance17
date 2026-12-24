import { useCallback, useState } from 'react';

export interface Run {
  agentId: string;
  /** What the agent was asked. */
  asked: string;
  at: string;
  failed?: boolean;
}

/** What each agent is working on, and the replies that came while the user was looking elsewhere. */
export function useRuns(isWatching: (agentId: string) => boolean) {
  const [running, setRunning] = useState<Run[]>([]);
  const [finished, setFinished] = useState<Run[]>([]);

  const onStart = useCallback((agentId: string, asked: string) => {
    const at = new Date().toISOString();
    setRunning((prev) => [...prev.filter((run) => run.agentId !== agentId), { agentId, asked, at }]);
    setFinished((prev) => prev.filter((run) => run.agentId !== agentId));
  }, []);

  const onEnd = useCallback(
    (agentId: string, asked: string, failed: boolean) => {
      setRunning((prev) => prev.filter((run) => run.agentId !== agentId));
      if (isWatching(agentId)) return;
      setFinished((prev) => [{ agentId, asked, failed, at: new Date().toISOString() }, ...prev.filter((run) => run.agentId !== agentId)]);
    },
    [isWatching],
  );

  const markSeen = useCallback((agentId: string) => setFinished((prev) => (prev.some((run) => run.agentId === agentId) ? prev.filter((run) => run.agentId !== agentId) : prev)), []);

  return { running, finished, onStart, onEnd, markSeen };
}
