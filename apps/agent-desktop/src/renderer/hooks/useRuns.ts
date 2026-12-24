import { useCallback, useState } from 'react';

export interface Run {
  agentId: string;
  /** What the agent was asked. */
  asked: string;
  at: string;
  /** What it is doing at this moment, once it starts using its tools. */
  step?: string;
  failed?: boolean;
}

/** How a turn ended. "quiet" needs no notice: the user stopped it, or it raised a request that is announced on its own. */
export type RunOutcome = 'answered' | 'failed' | 'quiet';

export const replyNotice = (name: string, asked: string, failed: boolean) => ({
  title: failed ? `${name}: لم يكتمل الرد` : `${name} رد عليك`,
  body: asked.slice(0, 120),
});

/** What each agent is working on, and the replies that came while the user was looking elsewhere. */
export function useRuns(isWatching: (agentId: string) => boolean) {
  const [running, setRunning] = useState<Run[]>([]);
  const [finished, setFinished] = useState<Run[]>([]);

  const onStart = useCallback((agentId: string, asked: string) => {
    const at = new Date().toISOString();
    setRunning((prev) => [...prev.filter((run) => run.agentId !== agentId), { agentId, asked, at }]);
    setFinished((prev) => prev.filter((run) => run.agentId !== agentId));
  }, []);

  const onStep = useCallback((agentId: string, step?: string) => {
    setRunning((prev) => prev.map((run) => (run.agentId === agentId && run.step !== step ? { ...run, step } : run)));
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

  return { running, finished, onStart, onStep, onEnd, markSeen };
}
