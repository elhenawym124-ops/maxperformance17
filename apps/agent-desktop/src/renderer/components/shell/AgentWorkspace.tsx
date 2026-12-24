import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentInstructions, AgentRecord } from '@shared/contract';
import { AgentChatPanel, useAgentChat } from '@/components/chat';
import type { AgentChatController } from '@/components/chat';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge, desktopTransport } from '@/lib/desktopTransport';
import type { Grace } from '@/hooks/useGrace';

/** What the open agent's conversation exposes to the sidebar and the command palette. */
export type ChatSnapshot = Pick<
  AgentChatController,
  'sessions' | 'activeId' | 'historyReady' | 'applySession' | 'openSession' | 'newSession' | 'renameSession' | 'deleteSession'
> & {
  /** Starts a new conversation with this text ready to send. */
  ask: (text: string) => void;
};

export interface AgentWorkspaceProps {
  agent: AgentRecord;
  userId: string;
  /** The agent whose conversations the sidebar lists. */
  active: boolean;
  /** False while another screen covers the conversation. */
  visible: boolean;
  grace: Grace;
  approvalsOpen: boolean;
  onApprovalsOpenChange: (open: boolean) => void;
  onSnapshot: (agentId: string, snapshot: ChatSnapshot) => void;
  onRunStart: (agentId: string, asked: string) => void;
  onRunEnd: (agentId: string, asked: string, failed: boolean) => void;
}

/**
 * One agent = one hook instance, so switching agents never leaks the previous transcript.
 * It stays mounted, undrawn, while its agent is still working: the reply lands where it was asked.
 */
export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  agent,
  userId,
  active,
  visible,
  grace,
  approvalsOpen,
  onApprovalsOpenChange,
  onSnapshot,
  onRunStart,
  onRunEnd,
}) => {
  const { name, job } = agentTitle(agent);
  const chat = useAgentChat({
    agentId: agent.id,
    agentName: name,
    transport: desktopTransport,
    storagePrefix: `agent-studio:${userId}`,
    onApprovalRaised: () => visible && onApprovalsOpenChange(true),
  });
  const { sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession, reloadPending, sending, setInput } =
    chat;

  const messagesRef = useRef(chat.messages);
  messagesRef.current = chat.messages;
  const askedRef = useRef<string | null>(null);
  useEffect(() => {
    const last = (role: string) => [...messagesRef.current].reverse().find((message) => message.role === role)?.text ?? '';
    if (sending) {
      askedRef.current = last('user');
      onRunStart(agent.id, askedRef.current);
    } else if (askedRef.current !== null) {
      const { length } = messagesRef.current;
      onRunEnd(agent.id, askedRef.current, messagesRef.current[length - 1]?.role === 'error');
      askedRef.current = null;
    }
  }, [agent.id, onRunEnd, onRunStart, sending]);

  const ask = useCallback(
    (text: string) => {
      newSession();
      setInput(text);
    },
    [newSession, setInput],
  );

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
    reportRef.current(agent.id, { sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession, ask });
  }, [active, agent.id, sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession, ask]);

  if (!visible) return null;
  return (
    <AgentChatPanel
      chat={chat}
      agentName={name}
      agentJob={job}
      agentRole={agent.role}
      grace={grace}
      approvalsOpen={approvalsOpen}
      onApprovalsOpenChange={onApprovalsOpenChange}
      currentInstructions={instructions}
    />
  );
};
