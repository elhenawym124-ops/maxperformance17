import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentInstructions, AgentRecord, CompanyOption, LayoutMode } from '@shared/contract';
import { AgentChatPanel, useAgentChat } from '@/components/chat';
import type { AgentChatController } from '@/components/chat';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge, desktopTransport } from '@/lib/desktopTransport';
import { getAgentToolLabel } from '@/lib/agentLabels';
import type { Grace } from '@/hooks/useGrace';
import type { RunOutcome } from '@/hooks/useRuns';

/** What the open agent's conversation exposes to the sidebar and the command palette. */
export type ChatSnapshot = Pick<
  AgentChatController,
  'sessions' | 'activeId' | 'historyReady' | 'applySession' | 'openSession' | 'newSession' | 'renameSession' | 'deleteSession'
> & {
  /** Starts a new conversation with this text ready to send. */
  ask: (text: string) => void;
  /** Starts a new conversation by sending this. */
  start: (text: string) => void;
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
  aboutOpen: boolean;
  onAboutOpenChange: (open: boolean) => void;
  conversations: React.ReactNode;
  companies?: CompanyOption[];
  currentCompanyId?: string;
  onAgentSkillsUpdated?: (agentId: string, nextSkills: string[]) => void;
  onAgentUpdated?: (agentId: string, patch: Partial<AgentRecord>) => void;
  onOpenSchedules: () => void;
  onOpenSettings?: (section: 'connections' | 'local-servers') => void;
  serverUrl?: string;
  libraryScope?: string;
  layoutMode?: LayoutMode;
  enableSuggestions?: boolean;
  enableRepeatOffers?: boolean;
  onSnapshot: (agentId: string, snapshot: ChatSnapshot) => void;
  onRunStart: (agentId: string, asked: string) => void;
  onRunStep: (agentId: string, step?: string) => void;
  onRunEnd: (agentId: string, asked: string, outcome: RunOutcome) => void;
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
  aboutOpen,
  onAboutOpenChange,
  conversations,
  companies,
  currentCompanyId,
  onAgentSkillsUpdated,
  onAgentUpdated,
  onOpenSchedules,
  onOpenSettings,
  serverUrl,
  libraryScope,
  layoutMode,
  enableSuggestions,
  enableRepeatOffers,
  onSnapshot,
  onRunStart,
  onRunStep,
  onRunEnd,
}) => {
  const { name, job } = agentTitle(agent);
  /** The running turn was stopped, or asked for a decision: neither is a reply to announce. */
  const quietRef = useRef(false);
  const chat = useAgentChat({
    agentId: agent.id,
    agentName: name,
    transport: desktopTransport,
    storagePrefix: `agent-studio:${userId}`,
    onApprovalRaised: () => {
      quietRef.current = true;
      if (visible) onApprovalsOpenChange(true);
    },
  });
  const { sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession, reloadPending, sending, setInput, stopping } =
    chat;

  const messagesRef = useRef(chat.messages);
  messagesRef.current = chat.messages;
  const askedRef = useRef<string | null>(null);
  useEffect(() => {
    if (stopping) quietRef.current = true;
  }, [stopping]);
  useEffect(() => {
    const last = (role: string) => [...messagesRef.current].reverse().find((message) => message.role === role)?.text ?? '';
    if (sending) {
      quietRef.current = false;
      askedRef.current = last('user');
      onRunStart(agent.id, askedRef.current);
    } else if (askedRef.current !== null) {
      const { length } = messagesRef.current;
      const failed = messagesRef.current[length - 1]?.role === 'error';
      onRunEnd(agent.id, askedRef.current, quietRef.current ? 'quiet' : failed ? 'failed' : 'answered');
      askedRef.current = null;
    }
  }, [agent.id, onRunEnd, onRunStart, sending]);

  const step = chat.messages.find((message) => message.streaming)?.toolCalls?.filter((call) => call.status === 'running').pop()?.name;
  useEffect(() => {
    const label = step ? getAgentToolLabel(step) : '';
    // A tool with no Arabic name yet says nothing useful here.
    if (sending) onRunStep(agent.id, /[\u0600-\u06FF]/.test(label) ? label : undefined);
  }, [agent.id, onRunStep, sending, step]);

  const ask = useCallback(
    (text: string) => {
      newSession();
      setInput(text);
    },
    [newSession, setInput],
  );

  // Sent once the new conversation is the open one, so it never lands in the previous.
  const [opening, setOpening] = useState<string | null>(null);
  const start = useCallback(
    (text: string) => {
      newSession();
      setOpening(text);
    },
    [newSession],
  );
  const { sendMessage } = chat;
  useEffect(() => {
    if (opening === null || activeId !== null || sending) return;
    setOpening(null);
    void sendMessage(opening);
  }, [activeId, opening, sendMessage, sending]);

  // An approval can be raised or decided anywhere (WhatsApp, the web): keep the cards current.
  useEffect(() => bridge().approvals.onChanged(({ approvals }) => void (approvals && reloadPending(approvals.filter((row) => !row.elsewhere)))), [reloadPending]);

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
    reportRef.current(agent.id, { sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession, ask, start });
  }, [active, agent.id, sessions, activeId, historyReady, applySession, openSession, newSession, renameSession, deleteSession, ask, start]);

  if (!visible && !active) return null;
  return (
    <div
      className={visible ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'route-covered'}
      aria-hidden={!visible || undefined}
      {...(!visible ? { inert: '' } : {})}
    >
      <AgentChatPanel
        chat={chat}
        agent={agent}
        agentName={name}
        agentJob={job}
        aboutOpen={aboutOpen}
        onAboutOpenChange={onAboutOpenChange}
        conversations={conversations}
        companies={companies}
        currentCompanyId={currentCompanyId}
        onAgentSkillsUpdated={onAgentSkillsUpdated}
        onAgentUpdated={onAgentUpdated}
        onOpenSchedules={onOpenSchedules}
        onOpenSettings={onOpenSettings}
        grace={grace}
        approvalsOpen={approvalsOpen}
        onApprovalsOpenChange={onApprovalsOpenChange}
        currentInstructions={instructions}
        serverUrl={serverUrl}
        libraryScope={libraryScope}
        layoutMode={layoutMode}
        enableSuggestions={enableSuggestions}
        enableRepeatOffers={enableRepeatOffers}
      />
    </div>
  );
};
