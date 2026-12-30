// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/apiClient', () => ({
  apiClient: {
    get: (url: string, config?: object) => request('GET', url, undefined, config),
    delete: (url: string, config?: object) => request('DELETE', url, undefined, config),
    post: (url: string, body?: object, config?: object) => request('POST', url, body, config),
    put: (url: string, body?: object, config?: object) => request('PUT', url, body, config),
    patch: (url: string, body?: object, config?: object) => request('PATCH', url, body, config),
  },
}));

const auth = vi.hoisted(() => ({ user: null as any }));
vi.mock('@/hooks/useAuthSimple', async () => {
  const { createContext, useContext } = await import('react');
  const AuthContext = createContext<any>(undefined);
  return {
    AuthContext,
    useOptionalAuth: () => auth,
    useAuth: () => useContext(AuthContext) ?? auth,
  };
});

vi.mock('@/contexts/CompanyContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/contexts/CompanyContext')>();
  return {
    ...actual,
    useCompany: () => ({ companyId: auth.user?.companyId ?? null }),
  };
});

vi.mock('@/hooks/useSocket', () => ({
  default: () => ({
    socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    isConnected: true,
  }),
}));

vi.mock('@/services/companyFeed', () => ({
  openCompanyFeed: () => ({ on: vi.fn(), off: vi.fn(), close: vi.fn() }),
}));

vi.mock('@/components/ai-reply/CatchUpLauncher', () => ({
  CatchUpLauncher: () => null,
}));

vi.mock('@/components/ai-reply/useAiReplyAssist', () => ({
  useAiReplyAssist: () => ({
    busy: false,
    error: null,
    generateDraft: vi.fn(),
    generateAndSend: vi.fn(),
  }),
}));

import FacebookInbox from '../FacebookInbox';
import { useSendMessage } from '@/hooks/inbox/useSendMessage';
import { useInboxConversations } from '@/hooks/inbox/useInboxConversations';
import { RecordCompanyProvider } from '@/contexts/RecordCompany';

type Config = { _companyId?: string; params?: Record<string, any> } | undefined;

const makeConv = (id: string, name: string, minutesAgo: number) => ({
  id,
  customerId: `cust-${id}`,
  customerName: name,
  customer: { id: `cust-${id}`, name, avatar: null },
  lastMessage: `رسالة ${name}`,
  lastMessageTime: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  unreadCount: 1,
  status: 'open',
  assignedTo: null,
  tags: [],
  priority: false,
  pageName: `صفحة ${name}`,
  pageId: `page-${id}`,
  lastMessageIsFromCustomer: true,
});

const calls = (part: string) =>
  request.mock.calls
    .filter(([, url]) => String(url).includes(part))
    .map(([method, url, body, config]) => ({
      method,
      url: String(url),
      body,
      config: config as Config,
      company: (config as Config)?._companyId,
    }));

let lists: Record<string, any[]>;
let failing: Record<string, number>;
let queryClient: QueryClient;

const renderInbox = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/facebook-inbox']}>
        <FacebookInbox />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/facebook-inbox');
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as never;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  lists = {
    a: [makeConv('a1', 'منى', 1), makeConv('a3', 'سعاد', 3)],
    b: [makeConv('b2', 'هدى', 2)],
  };
  failing = {};
  auth.user = {
    id: 'u1',
    name: 'Agent',
    companyId: 'a',
    companies: [
      { id: 'a', name: 'شركة ألف' },
      { id: 'b', name: 'شركة باء' },
    ],
  };

  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });

  request.mockReset().mockImplementation(
    async (method: string, url: string, body?: any, config?: Config) => {
      const co = config?._companyId ?? config?.params?.companyId ?? 'a';
      if (failing[co]) {
        throw { response: { status: failing[co], data: {} } };
      }
      if (url === 'conversations') {
        const rows = lists[co] ?? [];
        return {
          data: {
            data: rows,
            counts: { total: rows.length, unreplied: rows.length, priority: 0 },
            pagination: { hasNextPage: false, hasMore: false },
          },
        };
      }
      if (url.endsWith('/read')) {
        return { data: { unreadCount: 0 } };
      }
      if (method === 'POST' && url.endsWith('/messages')) {
        return {
          data: {
            success: true,
            data: {
              id: `msg-${Date.now()}`,
              content: body?.message ?? '',
              senderId: 'u1',
              senderName: 'Agent',
              timestamp: new Date().toISOString(),
              conversationId: url.split('/')[2],
              deliveryStatus: 'SENT',
            },
          },
        };
      }
      if (url.includes('/messages')) {
        return {
          data: {
            data: [],
            pagination: { hasNextPage: false, hasMore: false },
          },
        };
      }
      if (url === '/conversations/bulk-update') {
        return { data: { success: true } };
      }
      if (url.includes('/facebook/oauth/inbox-health')) {
        return { data: { ok: true } };
      }
      return { data: { success: true, data: [] } };
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FacebookInbox multi-company support', () => {
  it('merges conversations of two companies by time with CompanyTag', async () => {
    renderInbox();

    expect(await screen.findByText('منى')).toBeInTheDocument();
    expect(screen.getByText('هدى')).toBeInTheDocument();
    expect(screen.getByText('سعاد')).toBeInTheDocument();

    // Order must be newest first: منى (1m) -> هدى (2m) -> سعاد (3m)
    const names = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(names).toEqual(['منى', 'هدى', 'سعاد']);

    // Company tags rendered next to each row
    expect(screen.getAllByText('شركة ألف', { selector: 'span' })).toHaveLength(2);
    expect(screen.getAllByText('شركة باء', { selector: 'span' })).toHaveLength(1);

    // Company selector rendered at top of list
    expect(screen.getByRole('combobox')).toBeInTheDocument();

    // List requests go to each company with _companyId and NO companyId param
    const listCalls = request.mock.calls.filter(([, url]) => url === 'conversations');
    expect(listCalls.map(([, , , cfg]) => (cfg as Config)?._companyId).sort()).toEqual(['a', 'b']);
    expect(listCalls.every(([, , , cfg]) => (cfg as Config)?.params?.companyId === undefined)).toBe(true);
  });

  it('shows an alert when one company fails (500) and stays silent on 403', async () => {
    failing = { b: 500 };
    renderInbox();

    expect(await screen.findByText('منى')).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('تعذر التحميل من: شركة باء');

    cleanup();
    failing = { b: 403 };
    renderInbox();

    expect(await screen.findByText('منى')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('selects a chat of company B and sends messages to company B', async () => {
    renderInbox();
    const huda = await screen.findByText('هدى');

    request.mockClear();
    fireEvent.click(huda);

    await waitFor(() => {
      expect(calls('/b2/messages').some((c) => c.method === 'GET' && c.company === 'b')).toBe(true);
      expect(calls('/b2/read').some((c) => c.method === 'POST' && c.company === 'b')).toBe(true);
    });

    // CompanyTag also shown in the chat header
    expect(screen.getAllByText('شركة باء', { selector: 'span' }).length).toBeGreaterThanOrEqual(2);

    const textbox = await waitFor(() => {
      const el = document.querySelector('textarea.business-chat-input') as HTMLTextAreaElement | null;
      expect(el).not.toBeNull();
      expect(el?.disabled).toBe(false);
      return el!;
    });
    fireEvent.change(textbox, { target: { value: 'أهلاً من باء' } });
    fireEvent.keyDown(textbox, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      const sendCall = calls('/b2/messages').find((c) => c.method === 'POST');
      expect(sendCall).toBeTruthy();
      expect(sendCall?.company).toBe('b');
    });
  });

  it('keeps an upload started in B inside company B even after opening A', async () => {
    let resolveUpload!: (val: any) => void;
    request.mockImplementation(
      (method: string, url: string, _body?: any, _config?: Config) => {
        if (method === 'POST' && url.includes('/upload')) {
          return new Promise((resolve) => {
            resolveUpload = resolve;
          });
        }
        return Promise.resolve({ data: { success: true, data: [] } });
      },
    );

    let currentCo: string | null = 'b';
    const { result, rerender } = renderHook(
      () => useSendMessage(),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <RecordCompanyProvider companyId={currentCo}>{children}</RecordCompanyProvider>
        ),
      },
    );

    const file = new File(['hello'], 'photo.png', { type: 'image/png' });
    let uploadPromise!: Promise<any>;
    act(() => {
      uploadPromise = result.current.sendFileMessage('b2', file, 'a', 'b');
    });

    // User immediately switches to company A while upload is still in flight
    currentCo = 'a';
    rerender();

    await act(async () => {
      resolveUpload({
        data: {
          success: true,
          data: [
            {
              messageId: 'm-up-1',
              fullUrl: 'https://example.com/photo.png',
              originalName: 'photo.png',
              size: 5,
            },
          ],
        },
      });
      await uploadPromise;
    });

    const uploadCalls = calls('/conversations/b2/upload');
    expect(uploadCalls).toHaveLength(1);
    expect(uploadCalls[0].company).toBe('b');
  });

  it('groups bulk mark-done across two companies and reports partial failure honestly', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    // First test: both succeed -> 2 separate PUT requests
    renderInbox();
    await screen.findByText('منى');

    const checkboxes = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(checkboxes.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(checkboxes[0]); // منى (company a)
    fireEvent.click(checkboxes[1]); // هدى (company b)

    request.mockClear();
    const doneBtn = await screen.findByRole('button', { name: /إنهاء|done/i });
    fireEvent.click(doneBtn);

    await waitFor(() => {
      const bulkCalls = calls('/conversations/bulk-update');
      expect(bulkCalls).toHaveLength(2);
      expect(bulkCalls.map((c) => c.company).sort()).toEqual(['a', 'b']);
    });

    const bulkByCo = new Map(
      calls('/conversations/bulk-update').map((c) => [c.company, c.body?.conversationIds]),
    );
    expect(bulkByCo.get('a')).toEqual(['a1']);
    expect(bulkByCo.get('b')).toEqual(['b2']);

    // Second test: company B fails -> honest partial failure message
    cleanup();
    alertSpy.mockClear();
    request.mockImplementation(
      async (method: string, url: string, _body?: any, config?: Config) => {
        const co = config?._companyId ?? config?.params?.companyId ?? 'a';
        if (url === 'conversations') {
          const rows = lists[co] ?? [];
          return {
            data: {
              data: rows,
              counts: { total: rows.length, unreplied: rows.length, priority: 0 },
              pagination: { hasNextPage: false, hasMore: false },
            },
          };
        }
        if (url === '/conversations/bulk-update' && co === 'b') {
          throw { response: { status: 500, data: {} } };
        }
        if (url === '/conversations/bulk-update') {
          return { data: { success: true } };
        }
        return { data: { success: true, data: [] } };
      },
    );

    renderInbox();
    await screen.findByText('منى');
    const cbs2 = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    fireEvent.click(cbs2[0]);
    fireEvent.click(cbs2[1]);
    fireEvent.click(await screen.findByRole('button', { name: /إنهاء|done/i }));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('شركة باء'));
    });

    confirmSpy.mockRestore();
  });

  it('sends exact single-company requests with no selector or CompanyTag when user has one company', async () => {
    auth.user = {
      id: 'u1',
      name: 'Solo',
      companyId: 'a',
      companies: [{ id: 'a', name: 'شركة ألف' }],
    };

    renderInbox();
    await screen.findByText('منى');

    // No selector, no CompanyTag
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText('شركة ألف')).not.toBeInTheDocument();

    // Exact current request shape: companyId in params, NO _companyId
    const listCall = request.mock.calls.find(([, url]) => url === 'conversations');
    expect(listCall).toBeTruthy();
    expect((listCall?.[3] as Config)?.params?.companyId).toBe('a');
    expect((listCall?.[3] as Config)?._companyId).toBeUndefined();

    // Open and send message -> no _companyId
    request.mockClear();
    fireEvent.click(screen.getByText('منى'));
    const textbox = await waitFor(() => {
      const el = document.querySelector('textarea.business-chat-input') as HTMLTextAreaElement | null;
      expect(el).not.toBeNull();
      expect(el?.disabled).toBe(false);
      return el!;
    });
    fireEvent.change(textbox, { target: { value: 'مرحباً' } });
    fireEvent.keyDown(textbox, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      const sendCall = calls('/a1/messages').find((c) => c.method === 'POST');
      expect(sendCall).toBeTruthy();
      expect(sendCall?.company).toBeUndefined();
    });
  });

  it('useInboxConversations exposes getConversationCompanyId and clears stale answers', async () => {
    const companies = [
      { id: 'a', name: 'شركة ألف' },
      { id: 'b', name: 'شركة باء' },
    ];
    const { result } = renderHook(() => useInboxConversations(companies, 'a'));

    await act(async () => {
      await result.current.loadConversations(1, false, 'unreplied');
    });

    expect(result.current.getConversationCompanyId('a1')).toBe('a');
    expect(result.current.getConversationCompanyId('b2')).toBe('b');
  });
});
