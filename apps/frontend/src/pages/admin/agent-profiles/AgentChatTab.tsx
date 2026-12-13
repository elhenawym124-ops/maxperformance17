import React from "react";
import {
  UnifiedAgentChat,
  type UnifiedAgentChatProps,
} from "@/components/unified-agent-chat/UnifiedAgentChat";
import type { UnifiedInstructionSnapshot } from "@/components/unified-agent-chat/types";

interface AgentChatTabProps {
  agentId: string;
  agentName: string;
  agentRole?: string;
  currentInstructions?: UnifiedInstructionSnapshot;
  /** Reload the profile so an approved self-edit shows up without a page refresh. */
  onRefresh?: () => void;
}

export default function AgentChatTab({
  agentId,
  agentName,
  agentRole,
  currentInstructions,
  onRefresh,
}: AgentChatTabProps) {
  const props: UnifiedAgentChatProps = {
    agentId,
    agentName,
    agentRole,
    currentInstructions,
    onRefresh,
  };
  return <UnifiedAgentChat {...props} />;
}
