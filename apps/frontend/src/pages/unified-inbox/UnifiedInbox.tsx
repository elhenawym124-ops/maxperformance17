import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import '@/styles/unified-inbox-base.css';
import '@/styles/unified-inbox-primitives.css';
import '@/styles/unified-inbox-responsive.css';
import '@/styles/unified-inbox-list.css';
import '@/styles/unified-inbox-thread.css';
import '@/styles/unified-inbox-composer.css';
import '@/styles/unified-inbox-panel.css';

import { InboxTopBar } from './components/list/InboxTopBar';
import { InboxStage } from './components/InboxStage';
import { InboxCommentsPane } from './components/common/InboxCommentsPane';
import { UnifiedInboxModalsHost } from './components/UnifiedInboxModalsHost';

import { useWorkCompanies, type WorkCompanies } from '@/hooks/useWorkCompanies';
import { RecordCompanyProvider } from '@/contexts/RecordCompany';
import { useUnifiedInboxData } from './hooks/useUnifiedInboxData';
import { useUnifiedInboxMessages } from './hooks/useUnifiedInboxMessages';
import { useUnifiedInboxCustomerProfile } from './hooks/useUnifiedInboxCustomerProfile';
import { useUnifiedInboxActions } from './hooks/useUnifiedInboxActions';
import { useUnifiedInboxSocket } from './hooks/useUnifiedInboxSocket';
import { useUnifiedInboxModals } from './hooks/useUnifiedInboxModals';
import { useInboxShortcuts } from './hooks/useInboxShortcuts';

import type { UnifiedConversation } from './types/unifiedInboxTypes';
import type {
  InboxChannel,
  InboxFolder,
  InboxMode,
} from './types/unifiedInboxViewTypes';

const FOLDERS: InboxFolder[] = ['all', 'unread', 'unreplied', 'done', 'pinned'];
const CHANNELS: InboxChannel[] = [
  'all',
  'facebook',
  'instagram',
  'whatsapp',
  'telegram',
];
const MODES: InboxMode[] = ['messages', 'fb-comments', 'ig-comments'];

const readUrlState = () => {
  if (typeof window === 'undefined') {
    return {
      conversationId: null as string | null,
      companyId: null as string | null,
      order: false,
      folder: 'all' as InboxFolder,
      channel: 'all' as InboxChannel,
      mode: 'messages' as InboxMode,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const folder = params.get('folder') as InboxFolder | null;
  const channel = params.get('ch') as InboxChannel | null;
  const mode = params.get('mode') as InboxMode | null;
  return {
    conversationId: params.get('c'),
    companyId: params.get('co'),
    order: params.get('order') === '1',
    folder: folder && FOLDERS.includes(folder) ? folder : 'all',
    channel: channel && CHANNELS.includes(channel) ? channel : 'all',
    mode: mode && MODES.includes(mode) ? mode : 'messages',
  } as const;
};

/**
 * Unified Inbox shell — composition root only (state, effects, wiring).
 * Panes live in InboxStage; modals in UnifiedInboxModalsHost.
 */
const Inbox: React.FC<{ work: WorkCompanies; onRecordCompany: (companyId: string | null) => void }> = ({ work, onRecordCompany }) => {
  const { t } = useTranslation() as unknown as {
    t: (key: string, options?: Record<string, unknown>) => string;
  };
  const initialUrl = useMemo(readUrlState, []);
  const { mine, shown, openId, scope, setScope, feed } = work;

  const [mode, setMode] = useState<InboxMode>(initialUrl.mode);
  const [selectedConversation, setSelectedConversation] =
    useState<UnifiedConversation | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showProfilePanel, setShowProfilePanel] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= 1280;
  });

  const recordCompany = selectedConversation?.companyId ?? null;
  useEffect(() => onRecordCompany(recordCompany), [onRecordCompany, recordCompany]);

  const modals = useUnifiedInboxModals();

  const data = useUnifiedInboxData(selectedConversation, setSelectedConversation, shown);
  const messages = useUnifiedInboxMessages(
    selectedConversation,
    data.setConversations,
    setSelectedConversation,
  );
  const profile = useUnifiedInboxCustomerProfile(selectedConversation);
  const actions = useUnifiedInboxActions(
    selectedConversation,
    setSelectedConversation,
    data.setConversations,
    data.handleToggleConvStar,
  );

  useUnifiedInboxSocket(
    data.conversations,
    selectedConversation,
    setSelectedConversation,
    data.setConversations,
    messages.setMessages,
    messages.scrollToBottom,
    feed,
    mine.length ? data.reloadQuietly : undefined,
  );

  const openConversation = useCallback(
    (conversation: UnifiedConversation) => {
      messages.setSendError(null);
      setSelectedConversation(conversation);
      void messages.loadMessages(conversation);
      // WA threads expose the WhatsAppContact id as contactId; the profile
      // endpoint expects a Customer id until Wave-2 adds metadata.customerId.
      if (conversation.contactId && conversation.platform !== 'whatsapp') {
        void profile.loadCustomerProfile(conversation.contactId, conversation.companyId);
      } else {
        profile.setCustomerProfile(null);
      }
      void data.markRead(conversation);
    },
    [data, messages, profile],
  );

  // URL state sync for deep links (?c=&co=&folder=&ch=&mode=)
  const { folder, channel } = data;
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (folder !== 'all') params.set('folder', folder);
    else params.delete('folder');
    if (channel !== 'all') params.set('ch', channel);
    else params.delete('ch');
    if (mode !== 'messages') params.set('mode', mode);
    else params.delete('mode');
    if (selectedConversation) params.set('c', selectedConversation.id);
    else params.delete('c');
    const companyId = selectedConversation?.companyId;
    if (companyId && companyId !== openId) params.set('co', companyId);
    else params.delete('co');
    params.delete('order');
    const next = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${next ? `?${next}` : ''}`,
    );
  }, [folder, channel, mode, openId, selectedConversation]);

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    if (initialUrl.folder !== 'all') data.setFolder(initialUrl.folder);
    if (initialUrl.channel !== 'all') data.setChannel(initialUrl.channel);
    if (initialUrl.conversationId) {
      void data
        .loadConversationById(
          initialUrl.conversationId,
          mine.find(({ id }) => id === (initialUrl.companyId ?? openId)),
        )
        .then((conversation) => {
          if (!conversation) return;
          openConversation(conversation);
          if (initialUrl.order) modals.openQuickOrder();
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.body.classList.toggle(
      'app-shell-chat-active',
      Boolean(selectedConversation),
    );
    return () => document.body.classList.remove('app-shell-chat-active');
  }, [selectedConversation]);

  useEffect(() => {
    if (!messages.newMessage.trim()) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [messages.newMessage]);

  const markAllRead = useCallback(async () => {
    if (shown.length > 1 && !window.confirm(t('unifiedInbox.markAllReadConfirm'))) return;
    await data.markAllRead();
    toast.success(t('unifiedInbox.markAllReadSuccess'));
  }, [data, shown.length, t]);

  const nextConversation = useCallback(
    (direction: 1 | -1) => {
      if (!data.conversations.length) return;
      const index = selectedConversation
        ? data.conversations.findIndex((c) => c.id === selectedConversation.id)
        : -1;
      const nextIndex =
        index === -1
          ? 0
          : (index + direction + data.conversations.length) %
            data.conversations.length;
      const next = data.conversations[nextIndex];
      if (next) openConversation(next);
    },
    [data.conversations, selectedConversation, openConversation],
  );

  useInboxShortcuts({
    onSearch: () => {
      document.getElementById('mp-inbox-search')?.focus();
    },
    onSend: () => {
      if (selectedConversation) void messages.handleSendMessage();
    },
    onNext: () => nextConversation(1),
    onPrev: () => nextConversation(-1),
    onClose: () => {
      setShowShortcuts(false);
      modals.closeAll();
      if (window.innerWidth < 900 && selectedConversation) {
        setSelectedConversation(null);
      } else if (window.innerWidth < 1280 && showProfilePanel) {
        setShowProfilePanel(false);
      }
    },
    onHelp: () => setShowShortcuts(true),
  });

  const isCommentsMode = mode === 'fb-comments' || mode === 'ig-comments';

  return (
    <>
      <div
        className={[
          'business-inbox-shell',
          'mp-inbox',
          selectedConversation
            ? 'business-inbox-shell--conversation-active'
            : '',
        ]
          .filter(Boolean)
          .join(' ')}
        data-pane={selectedConversation ? 'chat' : 'list'}
      >
        <InboxTopBar
          mode={mode}
          onModeChange={setMode}
          companies={mine}
          company={scope}
          onCompanyChange={setScope}
          loading={data.loading}
          onRefresh={data.handleRefresh}
          selectMode={data.selectMode}
          onToggleSelectMode={() => {
            if (data.selectMode) {
              data.clearSelection();
              data.setSelectMode(false);
            } else {
              data.setSelectMode(true);
            }
          }}
          onMarkAllRead={markAllRead}
          unreadTotal={data.counts.unread}
          onOpenShortcuts={() => setShowShortcuts(true)}
          showProfilePanel={showProfilePanel}
          hasSelection={Boolean(selectedConversation)}
          onToggleProfilePanel={() => setShowProfilePanel((open) => !open)}
          onCatchUpDone={() => void data.handleRefresh()}
        />

        {isCommentsMode ? (
          <InboxCommentsPane />
        ) : (
          <InboxStage
            data={data}
            messages={messages}
            profile={profile}
            actions={actions}
            conversation={selectedConversation}
            onSelect={openConversation}
            onBackToList={() => setSelectedConversation(null)}
            showProfilePanel={showProfilePanel}
            onToggleProfilePanel={() => setShowProfilePanel((open) => !open)}
            onCloseProfilePanel={() => setShowProfilePanel(false)}
            onOpenQuickOrder={modals.openQuickOrder}
            onOpenTextGallery={modals.openTextGallery}
            onOpenImageGallery={modals.openImageGallery}
            onForwardMessage={modals.openForward}
            showCompany={shown.length > 1}
            onBulkStatus={(status) =>
              void data.handleBulkUpdate({ status }).then(data.handleRefresh)
            }
          />
        )}
      </div>

      <UnifiedInboxModalsHost
        modals={modals}
        selectedConversation={selectedConversation}
        conversations={data.conversations.filter(
          (conversation) => conversation.companyId === selectedConversation?.companyId,
        )}
        onAppendText={(text) =>
          messages.setNewMessage((previous) => previous + text)
        }
        onAddImages={(images) =>
          messages.setAttachments((previous) => [
            ...previous,
            ...images.map((image) => ({
              url: image.url,
              name: image.filename,
              type: 'image',
            })),
          ])
        }
        onForward={(targetConversationId) =>
          void actions.handleForwardMessage(
            modals.forwardMessage,
            targetConversationId,
          )
        }
        showShortcuts={showShortcuts}
        onCloseShortcuts={() => setShowShortcuts(false)}
      />
    </>
  );
};

/** The tools of the open conversation (orders, products, galleries) work in its company, whichever one is open. */
export const UnifiedInbox: React.FC = () => {
  const work = useWorkCompanies();
  const [recordCompany, setRecordCompany] = useState<string | null>(null);
  return (
    <RecordCompanyProvider companyId={recordCompany}>
      <Inbox work={work} onRecordCompany={setRecordCompany} />
    </RecordCompanyProvider>
  );
};

export default UnifiedInbox;
