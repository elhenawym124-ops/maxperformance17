/** @vitest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/apiClient', () => ({
  apiClient: {
    get: (url: string, config?: object) => request('GET', url, undefined, config),
    post: (url: string, body?: object, config?: object) => request('POST', url, body, config),
    put: (url: string, body?: object, config?: object) => request('PUT', url, body, config),
    patch: (url: string, body?: object, config?: object) => request('PATCH', url, body, config),
    delete: (url: string, config?: object) => request('DELETE', url, undefined, config),
  },
}));

vi.mock('@/services/indexedDBStorage', () => ({
  indexedDBStorage: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

const auth = vi.hoisted(() => ({
  user: null as any,
  isLoading: false,
  isAuthenticated: true,
}));
vi.mock('@/hooks/useAuthSimple', async () => {
  const { createContext, useContext } = await import('react');
  const AuthContext = createContext<any>(undefined);
  return {
    AuthContext,
    useOptionalAuth: () => auth,
    useAuth: () => useContext(AuthContext) ?? auth,
  };
});

const live = vi.hoisted(() => ({
  feed: new Map<string, (payload: unknown) => void>(),
  joined: vi.fn(),
}));
vi.mock('@/services/companyFeed', () => ({
  openCompanyFeed: (ids: string[]) => {
    live.joined(ids);
    return {
      on: (event: string, handler: (payload: unknown) => void) => live.feed.set(event, handler),
      off: (event: string) => live.feed.delete(event),
      close: () => live.feed.clear(),
    };
  },
}));

vi.mock('@/hooks/useSocket', () => ({
  default: () => ({ socket: { on: vi.fn(), off: vi.fn() } }),
}));

const i18nObj = vi.hoisted(() => ({
  t: (k: string) => k,
  i18n: { language: 'ar', dir: () => 'rtl' },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => i18nObj,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: () => ({
    getVirtualItems: () => [],
    getTotalSize: () => 0,
    measureElement: vi.fn(),
    scrollToIndex: vi.fn(),
  }),
}));

import {
  clearSessionCompanyMap,
  registerSessionCompany,
  useWhatsAppConversations,
  useWhatsAppQuickReplies,
  useWhatsAppSessions,
} from '@/hooks/useWhatsAppQueries';
import { useSendMessage } from '@/hooks/useWhatsAppMutations';
import { RecordCompanyProvider } from '@/contexts/RecordCompany';
import { ChatSidebar } from '../../components/ChatSidebar';
import { ChatSidebarHeader } from '../../components/chat-sidebar/ChatSidebarHeader';
import ChatWindow from '../../components/ChatWindow';

type Config = { _companyId?: string; params?: any } | undefined;

const at = (minute: number) =>
  new Date(Date.UTC(2026, 11, 1, 12, 0) - minute * 60_000).toISOString();

const makeContact = (
  id: string,
  sessionId: string,
  name: string,
  minute: number,
  companyId?: string,
  companyName?: string,
) => ({
  id,
  sessionId,
  jid: `2010000000${id}@s.whatsapp.net`,
  phoneNumber: `2010000000${id}`,
  name,
  pushName: name,
  profilePicUrl: null,
  companyId,
  companyName,
  isGroup: false,
  isNewsletter: false,
  category: null,
  unreadCount: 0,
  lastMessageAt: at(minute),
  isArchived: false,
  isPinned: false,
  isMuted: false,
  isBlocked: false,
  session: { name: `رقم ${sessionId}`, phoneNumber: '201000000000' },
  customer: null,
  lastMessage: {
    content: `رسالة ${name}`,
    messageType: 'TEXT',
    fromMe: false,
    timestamp: at(minute),
  },
  window: { isOpen: true, remainingSeconds: 3600, remainingLabel: '1h', windowExpiresAt: null },
});

const companies = [
  { id: 'a', name: 'سوان' },
  { id: 'b', name: 'فلورا' },
];

const createWrapper = () => {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
};

beforeEach(() => {
  localStorage.clear();
  clearSessionCompanyMap();
  request.mockReset();
  auth.user = {
    id: 'u-1',
    companyId: 'a',
    company: { id: 'a', name: 'سوان' },
    companies,
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WhatsApp multi-company support', () => {
  it('merges two companies by lastMessageAt and shows company tags', async () => {
    request.mockImplementation(async (_m: string, url: string, _b: any, cfg: Config) => {
      const cid = cfg?._companyId;
      if (url === '/whatsapp/sessions') {
        return {
          data: {
            sessions: [
              { id: `s-${cid}`, name: `خط ${cid}`, phoneNumber: null, status: 'connected', liveStatus: 'connected' },
            ],
          },
        };
      }
      if (url === '/whatsapp/conversations') {
        const rows =
          cid === 'a'
            ? [makeContact('1', 's-a', 'منى', 1), makeContact('3', 's-a', 'سعاد', 3)]
            : [makeContact('2', 's-b', 'هدى', 2)];
        return {
          data: {
            conversations: rows,
            counts: { all: rows.length, unread: 1, groups: 0, unreplied: 0, archived: 0 },
            pagination: { page: 1, limit: 30, total: rows.length, totalPages: 1 },
          },
        };
      }
      return { data: {} };
    });

    const wrapper = createWrapper();
    const { result } = renderHook(
      () => useWhatsAppConversations('all', 30, {}, undefined, companies as any),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const merged = result.current.data!.pages[0]!.conversations;
    expect(merged.map((c) => c.name)).toEqual(['منى', 'هدى', 'سعاد']);
    expect(merged.map((c) => c.companyName)).toEqual(['سوان', 'فلورا', 'سوان']);
    expect(result.current.data!.pages[0]!.counts?.all).toBe(3);

    render(
      <MemoryRouter>
        <ChatSidebar
          sessions={[
            { id: 'all', name: 'كل الجلسات', phoneNumber: null, status: 'connected', liveStatus: 'connected' },
            { id: 's-a', name: 'خط A', phoneNumber: null, status: 'connected', liveStatus: 'connected', companyId: 'a', companyName: 'سوان' },
            { id: 's-b', name: 'خط B', phoneNumber: null, status: 'connected', liveStatus: 'connected', companyId: 'b', companyName: 'فلورا' },
          ]}
          conversations={merged}
          statuses={[]}
          selectedSession="all"
          selectedContact={null}
          currentUserProfile={null}
          isLoadingConversations={false}
          isLoadingMoreConversations={false}
          hasMoreConversations={false}
          isLoadingStatuses={false}
          onSelectSession={vi.fn()}
          onSelectContact={vi.fn()}
          onOpenProfile={vi.fn()}
          onOpenNewChat={vi.fn()}
          onOpenNewGroup={vi.fn()}
          onOpenPrivacySettings={vi.fn()}
          onOpenBusinessProfile={vi.fn()}
          onSyncHistory={vi.fn()}
          onPinChat={vi.fn()}
          onArchiveChat={vi.fn()}
          onDeleteChat={vi.fn()}
          onBlockContact={vi.fn()}
          onMuteChat={vi.fn()}
          onMarkAsRead={vi.fn()}
          onLoadMore={vi.fn()}
          onAddStatus={vi.fn()}
          onOpenBroadcast={vi.fn()}
          onOpenCheckNumber={vi.fn()}
          onOpenLabels={vi.fn()}
          showCompanyTag
          work={{ mine: companies as any, shown: companies as any, openId: 'a', scope: '', setScope: vi.fn(), feed: null }}
          filterType="all"
          onFilterTypeChange={vi.fn()}
          searchTerm=""
          onSearchChange={vi.fn()}
          showArchived={false}
          onToggleArchived={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('سوان').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('فلورا').length).toBeGreaterThanOrEqual(1);

    cleanup();
    const ref = { current: null as HTMLDivElement | null };
    const fileRef = { current: null as HTMLInputElement | null };
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <ChatWindow
            sessions={[]}
            showCompanyTag={true}
            selectedContact={merged[1]!}
            messages={[]}
            loadingMessages={false}
            virtualItems={[]}
            totalHeight={0}
            measureElement={vi.fn()}
            messagesContainerRef={ref as any}
            typingUsers={new Set()}
            newMessage=""
            setNewMessage={vi.fn()}
            showEmojiPicker={false}
            setShowEmojiPicker={vi.fn()}
            replyingTo={null}
            setReplyingTo={vi.fn()}
            isRecording={false}
            setIsRecording={vi.fn()}
            isSendingMessage={false}
            onSendMessage={vi.fn()}
            onFileUpload={vi.fn()}
            onVoiceNoteSend={vi.fn()}
            onOpenContactInfo={vi.fn()}
            onMessageContextMenu={vi.fn()}
            getContactName={(c) => c.name || ''}
            getParticipantName={(j) => j}
            onOpenPoll={vi.fn()}
            onOpenButtons={vi.fn()}
            onOpenList={vi.fn()}
            onOpenCatalog={vi.fn()}
            onOpenLocation={vi.fn()}
            onOpenOrder={vi.fn()}
            fileInputRef={fileRef as any}
          />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText('هدى')).toBeInTheDocument();
    expect(screen.getByText('فلورا')).toBeInTheDocument();
  });

  it('reports 500 failure by company name and stays silent on 403', async () => {
    request.mockImplementation(async (_m: string, url: string, _b: any, cfg: Config) => {
      if (url === '/whatsapp/conversations') {
        if (cfg?._companyId === 'b') {
          throw { response: { status: 500, data: {} } };
        }
        return {
          data: {
            conversations: [makeContact('1', 's-a', 'منى', 1)],
            counts: { all: 1, unread: 0, groups: 0, unreplied: 0, archived: 0 },
            pagination: { page: 1, limit: 30, total: 1, totalPages: 1 },
          },
        };
      }
      return { data: {} };
    });

    const { result: res500 } = renderHook(
      () => useWhatsAppConversations('all', 30, {}, undefined, companies as any),
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(res500.current.isSuccess).toBe(true));
    expect(res500.current.missingCompanies).toEqual(['فلورا']);
    expect(res500.current.data!.pages[0]!.conversations.map((c) => c.name)).toEqual(['منى']);

    render(
      <MemoryRouter>
        <ChatSidebar
          sessions={[]}
          conversations={[]}
          statuses={[]}
          selectedSession="all"
          selectedContact={null}
          currentUserProfile={null}
          isLoadingConversations={false}
          isLoadingMoreConversations={false}
          hasMoreConversations={false}
          isLoadingStatuses={false}
          onSelectSession={vi.fn()}
          onSelectContact={vi.fn()}
          onOpenProfile={vi.fn()}
          onOpenNewChat={vi.fn()}
          onOpenNewGroup={vi.fn()}
          onOpenPrivacySettings={vi.fn()}
          onOpenBusinessProfile={vi.fn()}
          onSyncHistory={vi.fn()}
          onPinChat={vi.fn()}
          onArchiveChat={vi.fn()}
          onDeleteChat={vi.fn()}
          onBlockContact={vi.fn()}
          onMuteChat={vi.fn()}
          onMarkAsRead={vi.fn()}
          onLoadMore={vi.fn()}
          onAddStatus={vi.fn()}
          onOpenBroadcast={vi.fn()}
          onOpenCheckNumber={vi.fn()}
          onOpenLabels={vi.fn()}
          missingCompanies={['فلورا']}
          filterType="all"
          onFilterTypeChange={vi.fn()}
          searchTerm=""
          onSearchChange={vi.fn()}
          showArchived={false}
          onToggleArchived={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('تعذر التحميل من: فلورا');
    expect(screen.queryByText('conversations.noConversations')).not.toBeInTheDocument();

    // Now test 403 silent
    request.mockImplementation(async (_m: string, url: string, _b: any, cfg: Config) => {
      if (url === '/whatsapp/conversations') {
        if (cfg?._companyId === 'b') {
          throw { response: { status: 403, data: {} } };
        }
        return {
          data: {
            conversations: [makeContact('1', 's-a', 'منى', 1)],
            counts: { all: 1, unread: 0, groups: 0, unreplied: 0, archived: 0 },
            pagination: { page: 1, limit: 30, total: 1, totalPages: 1 },
          },
        };
      }
      return { data: {} };
    });

    const { result: res403 } = renderHook(
      () => useWhatsAppConversations('all', 30, {}, undefined, companies as any),
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(res403.current.isSuccess).toBe(true));
    expect(res403.current.missingCompanies).toEqual([]);
  });

  it('sends a message in a chat of company B to company B', async () => {
    registerSessionCompany('s-b', 'b', 'فلورا');
    request.mockResolvedValue({ data: { success: true, message: { id: 'm1' } } });

    const { result } = renderHook(() => useSendMessage(), { wrapper: createWrapper() });
    await act(async () => {
      await result.current.mutateAsync({
        sessionId: 's-b',
        to: '201000000002@s.whatsapp.net',
        text: 'مرحبا من فلورا',
        userId: 'u-1',
      });
    });

    const sendCall = request.mock.calls.find(
      ([method, url]) => method === 'POST' && url === '/whatsapp/messages/send',
    );
    expect(sendCall).toBeDefined();
    expect((sendCall![3] as Config)?._companyId).toBe('b');
  });

  it('isolates quick replies cache between company A and company B', async () => {
    request.mockImplementation(async (_m: string, url: string, _b: any, cfg: Config) => {
      if (url === '/whatsapp/quick-replies') {
        return {
          data: {
            quickReplies:
              cfg?._companyId === 'b'
                ? [{ id: 'qr-b', title: 'رد فلورا', shortcut: '/b', content: 'مرحبا فلورا', category: 'عام' }]
                : [{ id: 'qr-a', title: 'رد سوان', shortcut: '/a', content: 'مرحبا سوان', category: 'عام' }],
          },
        };
      }
      return { data: {} };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapCompany = (companyId: string) => ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>
        <RecordCompanyProvider companyId={companyId}>{children}</RecordCompanyProvider>
      </QueryClientProvider>
    );

    const { result: resA } = renderHook(() => useWhatsAppQuickReplies(), {
      wrapper: wrapCompany('a'),
    });
    await waitFor(() => expect(resA.current.isSuccess).toBe(true));
    expect(resA.current.data!.map((q) => q.title)).toEqual(['رد سوان']);

    const { result: resB } = renderHook(() => useWhatsAppQuickReplies(), {
      wrapper: wrapCompany('b'),
    });
    await waitFor(() => expect(resB.current.isSuccess).toBe(true));
    expect(resB.current.data!.map((q) => q.title)).toEqual(['رد فلورا']);
    expect(resB.current.data!.some((q) => q.title === 'رد سوان')).toBe(false);
  });

  it('disables "delete all" when "all" is picked across multiple companies', async () => {
    const onDeleteAll = vi.fn();
    render(
      <MemoryRouter>
        <ChatSidebarHeader
          multiSelectMode={false}
          selectedJids={new Set()}
          conversations={[]}
          onExitMultiSelect={vi.fn()}
          onToggleSelectAll={vi.fn()}
          currentUserProfile={null}
          onOpenProfile={vi.fn()}
          isSelectedSessionConnected={true}
          showArchived={false}
          sessionOptions={[
            { id: 's-a', name: 'خط A', phoneNumber: null, status: 'connected', liveStatus: 'connected', companyId: 'a', companyName: 'سوان' },
            { id: 's-b', name: 'خط B', phoneNumber: null, status: 'connected', liveStatus: 'connected', companyId: 'b', companyName: 'فلورا' },
          ]}
          resolvedSessionValue="all"
          onSelectSession={vi.fn()}
          onOpenNewChat={vi.fn()}
          onOpenNewGroup={vi.fn()}
          onSyncHistory={vi.fn()}
          isSyncingHistory={false}
          selectedSession="all"
          onOpenBroadcast={vi.fn()}
          onOpenLabels={vi.fn()}
          onEnterMultiSelect={vi.fn()}
          onDeleteAll={onDeleteAll}
          disableDeleteAll={true}
          showCompanyTag={true}
          onOpenBusinessProfile={vi.fn()}
          onOpenPrivacySettings={vi.fn()}
          onOpenCheckNumber={vi.fn()}
          onToggleArchived={vi.fn()}
          translate={(k) => k}
          isRtl={true}
        />
      </MemoryRouter>,
    );

    const moreBtn = screen.getByLabelText('المزيد');
    fireEvent.pointerDown(moreBtn);
    fireEvent.click(moreBtn);

    const deleteAllItem = await screen.findByText('حذف كل المحادثات');
    const menuItem = deleteAllItem.closest('[role="menuitem"]');
    expect(menuItem).toHaveAttribute('data-disabled');
    fireEvent.click(deleteAllItem);
    expect(onDeleteAll).not.toHaveBeenCalled();
  });

  it('keeps single-company requests identical without _companyId or company tags', async () => {
    request.mockImplementation(async (_m: string, url: string) => {
      if (url === '/whatsapp/sessions') {
        return {
          data: {
            sessions: [
              { id: 's-1', name: 'خط رئيسي', phoneNumber: null, status: 'connected', liveStatus: 'connected' },
            ],
          },
        };
      }
      if (url === '/whatsapp/conversations') {
        return {
          data: {
            conversations: [makeContact('1', 's-1', 'منى', 1)],
            counts: { all: 1, unread: 0, groups: 0, unreplied: 0, archived: 0 },
            pagination: { page: 1, limit: 30, total: 1, totalPages: 1 },
          },
        };
      }
      return { data: {} };
    });

    const wrapper = createWrapper();
    const { result: sess } = renderHook(() => useWhatsAppSessions(undefined, undefined), {
      wrapper,
    });
    const { result: convs } = renderHook(
      () => useWhatsAppConversations('all', 30, {}, undefined, undefined),
      { wrapper },
    );
    await waitFor(() => expect(sess.current.isSuccess).toBe(true));
    await waitFor(() => expect(convs.current.isSuccess).toBe(true));

    expect(
      request.mock.calls.every(([, , , cfg]) => (cfg as Config)?._companyId === undefined),
    ).toBe(true);

    render(
      <MemoryRouter>
        <ChatSidebar
          sessions={sess.current.data || []}
          conversations={convs.current.data!.pages[0]!.conversations}
          statuses={[]}
          selectedSession="all"
          selectedContact={null}
          currentUserProfile={null}
          isLoadingConversations={false}
          isLoadingMoreConversations={false}
          hasMoreConversations={false}
          isLoadingStatuses={false}
          onSelectSession={vi.fn()}
          onSelectContact={vi.fn()}
          onOpenProfile={vi.fn()}
          onOpenNewChat={vi.fn()}
          onOpenNewGroup={vi.fn()}
          onOpenPrivacySettings={vi.fn()}
          onOpenBusinessProfile={vi.fn()}
          onSyncHistory={vi.fn()}
          onPinChat={vi.fn()}
          onArchiveChat={vi.fn()}
          onDeleteChat={vi.fn()}
          onBlockContact={vi.fn()}
          onMuteChat={vi.fn()}
          onMarkAsRead={vi.fn()}
          onLoadMore={vi.fn()}
          onAddStatus={vi.fn()}
          onOpenBroadcast={vi.fn()}
          onOpenCheckNumber={vi.fn()}
          onOpenLabels={vi.fn()}
          showCompanyTag={false}
          work={{ mine: [], shown: [], openId: 'a', scope: '', setScope: vi.fn(), feed: null }}
          filterType="all"
          onFilterTypeChange={vi.fn()}
          searchTerm=""
          onSearchChange={vi.fn()}
          showArchived={false}
          onToggleArchived={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('combobox', { name: /unifiedInbox\.company/ })).toBeNull();
    expect(screen.queryByText('سوان')).toBeNull();

    cleanup();
    const ref = { current: null as HTMLDivElement | null };
    const fileRef = { current: null as HTMLInputElement | null };
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <ChatWindow
            sessions={[]}
            showCompanyTag={false}
            selectedContact={{ ...convs.current.data!.pages[0]!.conversations[0]!, companyName: 'سوان' }}
            messages={[]}
            loadingMessages={false}
            virtualItems={[]}
            totalHeight={0}
            measureElement={vi.fn()}
            messagesContainerRef={ref as any}
            typingUsers={new Set()}
            newMessage=""
            setNewMessage={vi.fn()}
            showEmojiPicker={false}
            setShowEmojiPicker={vi.fn()}
            replyingTo={null}
            setReplyingTo={vi.fn()}
            isRecording={false}
            setIsRecording={vi.fn()}
            isSendingMessage={false}
            onSendMessage={vi.fn()}
            onFileUpload={vi.fn()}
            onVoiceNoteSend={vi.fn()}
            onOpenContactInfo={vi.fn()}
            onMessageContextMenu={vi.fn()}
            getContactName={(c) => c.name || ''}
            getParticipantName={(j) => j}
            onOpenPoll={vi.fn()}
            onOpenButtons={vi.fn()}
            onOpenList={vi.fn()}
            onOpenCatalog={vi.fn()}
            onOpenLocation={vi.fn()}
            onOpenOrder={vi.fn()}
            fileInputRef={fileRef as any}
          />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText('منى')).toBeInTheDocument();
    expect(screen.queryByText('سوان')).toBeNull();
  });
});
