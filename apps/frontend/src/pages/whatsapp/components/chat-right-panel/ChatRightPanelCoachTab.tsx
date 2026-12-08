import React, { useMemo } from 'react';
import type { Contact, Message } from '../../../../hooks/useWhatsAppQueries';
import { AgentCoachPanel, type CoachTranscriptMessage } from '@/components/agent-eval/AgentCoachPanel';

export interface ChatRightPanelCoachTabProps {
  contact: Contact | null;
  messages: Message[];
  isArabic: boolean;
}

/**
 * WhatsApp chat adapter: hands the shared agent panel the thread keys of the
 * open contact (WhatsApp jid for the transcript, conversation id for the
 * unified review history) plus the messages already loaded on the page.
 */
export const ChatRightPanelCoachTab: React.FC<ChatRightPanelCoachTabProps> = ({
  contact,
  messages,
  isArabic,
}) => {
  const threadId = contact?.jid || contact?.id || '';
  const conversationId = contact?.customer?.conversations?.[0]?.id || null;
  const customerName = contact?.customer
    ? `${contact.customer.firstName || ''} ${contact.customer.lastName || ''}`.trim()
    : contact?.name || contact?.pushName || '';

  const transcript = useMemo<CoachTranscriptMessage[]>(
    () =>
      (messages || [])
        .slice(-12)
        .filter((message) => typeof message.content === 'string' && message.content.trim())
        .map((message) => ({
          role: !message.fromMe
            ? ('customer' as const)
            : message.isAIResponse
              ? ('ai' as const)
              : ('human' as const),
          text: (message.content || '').trim().slice(0, 2000),
          at: message.timestamp || null,
        })),
    [messages],
  );

  const orderContext = useMemo(
    () => ({
      channel: 'whatsapp',
      customerName,
      phone: contact?.jid?.split('@')[0] || '',
      customerStatus: contact?.customer?.status || null,
      unreadCount: contact?.unreadCount ?? null,
    }),
    [contact, customerName],
  );

  return (
    <AgentCoachPanel
      threadId={threadId}
      conversationId={conversationId}
      sessionId={contact?.sessionId || null}
      messages={transcript}
      isArabic={isArabic}
      orderContext={orderContext}
      withCommand
    />
  );
};

export default ChatRightPanelCoachTab;
