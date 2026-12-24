import React, { useEffect, useRef, useState } from 'react';
import type { AgentInstructions, AgentRecord } from '@shared/contract';
import { AgentChatPanel, useAgentChat } from '@/components/chat';
import type { AgentChatController } from '@/components/chat';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge, desktopTransport } from '@/lib/desktopTransport';

/** What the open agent's conversation exposes to the sidebar and the command palette. */
export type ChatSnapshot = Pick<
  AgentChatController,
  'sessions' | 'activeId' | 'historyReady' | 'applySession' | 'openSession' | 'newSession' | 'renameSession' | 'deleteSession'
>;

export interface AgentWorkspaceProps {
  agent: AgentRecord;
  userId: string;
  active: boolean;
  approvalsOpen: boolean;
  onApprovalsOpenChange: (open: boolean) => void;
  onSnapshot: (agentId: string, snapshot: ChatSnapshot) => void;
  onRunningChange: (agentId: string, running: boolean) => void;
}

/**
 * One agent = one hook instance, so switching agents never leaks the previous transcript.
 * It stays mounted, undrawn, while its agent is still working: the reply lands where it was asked.
 */
export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  agent,
  userId,
  active,
  approvalsOpen,
  onApprovalsOpenChange,
  onSnapshot,
  onRunningChange,
}) => {
  const { name, job } = agentTitle(agent);
  const chat = useAgentChat({
    agentId: agent.id,
    agentName: name,
    transport: desktopTransport,
    storagePrefix: `agent-studio:${userId}`,
    onApprovalRaised: () => active && onApprovalsOpenChange(true),
  });
  const { sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession, reloadPending, sending } =
    chat;

  useEffect(() => onRunningChange(agent.id, sending), [agent.id, onRunningChange, sending]);

  // An approval can be raised or decided anywhere (WhatsApp, the web): keep the cards current.
  useEffect(() => bridge().approvals.onChanged(({ approvals }) => void (approvals && reloadPending(approvals))), [reloadPending]);

  // What an instruction edit would replace, read when such an edit is waiting.
  const [instructions, setInstructions] = useState<AgentInstructions>();
  const edits = chat.pending.filter((item) => item.tool === 'update_agent_instructions').map((item) => item.id).join();
  useEffect(() => {
    if (!edits) return;
    void bridge()
      .agents.instructions(agent.id)
      .then((result) => result.success && setInstructions(result.files));
  }, [agent.id, edits]);

  // The parent stores a snapshot; keep its identity out of the deps so this never loops.
  const reportRef = useRef(onSnapshot);
  reportRef.current = onSnapshot;
  useEffect(() => {
    if (!active) return;
    reportRef.current(agent.id, { sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession });
  }, [active, agent.id, sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession]);

  if (!active) return null;
  return (
    <AgentChatPanel
      chat={chat}
      agentName={name}
      agentJob={job}
      agentRole={agent.role}
      approvalsOpen={approvalsOpen}
      onApprovalsOpenChange={onApprovalsOpenChange}
      currentInstructions={instructions}
    />
  );
};
