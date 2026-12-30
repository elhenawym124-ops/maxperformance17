// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/apiClient', () => ({
  apiClient: {
    get: (url: string, config?: object) => request('GET', url, undefined, config),
    delete: (url: string, config?: object) => request('DELETE', url, undefined, config),
    post: (url: string, body?: object, config?: object) => request('POST', url, body, config),
    put: (url: string, body?: object, config?: object) => request('PUT', url, body, config),
  },
}));
// The real one hands out the same function until the language changes.
const i18n = vi.hoisted(() => ({ t: (key: string) => key, i18n: { language: 'ar', dir: () => 'rtl' } }));
vi.mock('react-i18next', () => ({ useTranslation: () => i18n, initReactI18next: { type: '3rdParty', init: () => {} } }));
const auth = vi.hoisted(() => ({ user: null as object | null }));
vi.mock('@/hooks/useAuthSimple', async () => {
  const { createContext, useContext } = await import('react');
  const AuthContext = createContext<any>(undefined);
  return { AuthContext, useOptionalAuth: () => auth, useAuth: () => useContext(AuthContext) ?? auth };
});
const live = vi.hoisted(() => ({ feed: new Map<string, (payload: unknown) => void>(), shared: vi.fn(), joined: vi.fn() }));
vi.mock('@/services/companyFeed', () => ({
  openCompanyFeed: (ids: string[]) => {
    live.joined(ids);
    return { on: (event: string, handler: never) => live.feed.set(event, handler), off: (event: string) => live.feed.delete(event), close: () => live.feed.clear() };
  },
}));
vi.mock('@/services/socketService', () => ({ socketService: { connect: live.shared, on: vi.fn(), off: vi.fn() } }));
vi.mock('@/components/facebook-inbox/Modals/QuickOrderModal', async () => {
  const { useRecordCompanyId } = await import('@/contexts/RecordCompany');
  return { default: () => <div>quick order form of {useRecordCompanyId() ?? 'open'}</div> };
});
vi.mock('@/components/facebook-inbox/TextGallery/TextGalleryModal', () => ({ default: ({ isOpen, companyId }: { isOpen: boolean; companyId?: string }) => (isOpen ? <div>texts of {companyId}</div> : null) }));
vi.mock('@/components/facebook-inbox/ImageGallery/ImageGalleryModal', () => ({ default: () => null }));
vi.mock('@/components/ai-reply/CatchUpLauncher', () => ({ CatchUpLauncher: () => <button type="button">catch up</button> }));
vi.mock('@/pages/comments/PostsManagement', () => ({ default: () => null }));

import { UnifiedInbox } from '../UnifiedInbox';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 12, 0) - minute * 60_000).toISOString();
const thread = (id: string, name: string, minute: number) => ({
  id, platform: 'facebook', contactName: name, contactAvatar: null, contactId: `cust-${id}`, contactEmail: null, contactPhone: null,
  lastMessage: `رسالة ${name}`, lastMessageType: 'text', lastMessageTime: at(minute), lastMessageIsFromCustomer: true,
  unreadCount: 1, status: 'active', assignedTo: null, isPinned: false, isMuted: false, tags: [], metadata: {},
});
type Config = { _companyId?: string } | undefined;
let lists: Record<string, object[]>;
let failing: Record<string, number>;
let onSend: (() => Promise<unknown>) | null;

const companyOf = (config: Config) => config?._companyId ?? 'open';
const calls = (part: string) => request.mock.calls.filter(([, url]) => url.includes(part)).map(([method, url, body, config]) => ({ method, url, body, company: (config as Config)?._companyId }));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/unified-inbox');
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as never;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  lists = { a: [thread('a1', 'منى', 1), thread('a3', 'سعاد', 3)], b: [thread('b2', 'هدى', 2)] };
  failing = {};
  onSend = null;
  auth.user = { id: 'u', companyId: 'a', companies: [{ id: 'a', name: 'سوان' }, { id: 'b', name: 'فلورا' }] };
  request.mockReset().mockImplementation(async (method: string, url: string, body: { content?: string } | undefined, config: Config) => {
    const company = companyOf(config);
    if (failing[company]) throw { response: { status: failing[company], data: {} } };
    if (url.includes('/folders/counts')) return { data: { success: true, data: { unread: company === 'b' ? 4 : 3 } } };
    if (url.includes('/conversations?')) return { data: { success: true, data: lists[company] ?? lists['a'], pagination: { totalPages: 1 } } };
    if (method === 'POST' && url.endsWith('/messages')) {
      if (onSend) return onSend();
      return { data: { success: true, data: { id: 'm-new', content: body?.content, isFromCustomer: false, timestamp: at(0), type: 'text' } } };
    }
    if (url.includes('/messages')) return { data: { success: true, data: [], pagination: { totalPages: 1 } } };
    if (url.match(/conversations\/[^/]+$/)) return { data: { success: true, data: Object.values(lists).flat().find((row) => url.endsWith((row as { id: string }).id)) } };
    return { data: { success: true, data: [], texts: [] } };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const Where = () => <output>{useLocation().search}</output>;
const start = async () => {
  render(
    <MemoryRouter initialEntries={['/unified-inbox']}>
      <UnifiedInbox />
      <Where />
    </MemoryRouter>,
  );
  await screen.findByText('منى');
};
const list = () => screen.getAllByRole('button').filter((button) => button.classList.contains('mp-list-row'));
const names = () => list().map((item) => item.querySelector('.mp-list-row__name')?.textContent);
const open = async (name: string) => {
  fireEvent.click(list().find((item) => item.textContent?.includes(name))!);
  await waitFor(() => expect(document.querySelector('.mp-chat-title__name')?.textContent).toBe(name));
};
const composer = () => document.querySelector('.mp-chat textarea') as HTMLTextAreaElement;
const write = (text: string) => fireEvent.change(composer(), { target: { value: text } });
const send = () => fireEvent.click(document.querySelector('.mp-composer__send') ?? screen.getByRole('button', { name: /unifiedInbox\.send|إرسال/ }));

describe('the inbox of someone with several companies', () => {
  it('lists every company together, each conversation under its name', async () => {
    await start();
    await waitFor(() => expect(names()).toEqual(['منى', 'هدى', 'سعاد']));
    expect(list().map((item) => item.querySelector('.mp-list-row__company')?.textContent)).toEqual(['سوان', 'فلورا', 'سوان']);
    expect(live.joined).toHaveBeenCalledWith(['b']);
  });

  it('keeps everything about a conversation in its own company', async () => {
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    request.mockClear();
    await open('هدى');
    expect(document.querySelector('.mp-chat-company')?.textContent).toBe('فلورا');
    write('أهلًا');
    send();
    await waitFor(() => expect(calls('/b2/messages').some(({ method }) => method === 'POST')).toBe(true));
    fireEvent.click(screen.getAllByRole('button', { name: /markAsResolved/ })[0]);
    await waitFor(() => expect(calls('/conversations/b2').some(({ method }) => method === 'PUT')).toBe(true));

    const about = request.mock.calls.filter(([, url]) => /b2|quick-replies|text-gallery|company-users/.test(url));
    expect(about.length).toBeGreaterThan(5);
    expect(about.filter(([, , , config]) => (config as Config)?._companyId !== 'b').map(([method, url]) => `${method} ${url}`)).toEqual([]);
  });

  it('shows one company alone when asked, and remembers it', async () => {
    await start();
    fireEvent.change(screen.getByRole('combobox', { name: 'unifiedInbox.company' }), { target: { value: 'b' } });
    await waitFor(() => expect(names()).toEqual(['هدى']));
    expect(list()[0].querySelector('.mp-list-row__company')).toBeNull();
    expect(screen.getByText('catch up')).toBeTruthy();
    cleanup();
    render(<MemoryRouter><UnifiedInbox /></MemoryRouter>);
    await screen.findByText('هدى');
    expect(names()).toEqual(['هدى']);
  });

  it('makes an order in the company of the customer, never in the open one', async () => {
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    await open('هدى');
    fireEvent.click(screen.getAllByRole('button', { name: 'unifiedInbox.quickOrder' })[0]);
    expect(await screen.findByText('quick order form of b')).toBeTruthy();
    cleanup();
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    await open('منى');
    fireEvent.click(screen.getAllByRole('button', { name: 'unifiedInbox.quickOrder' })[0]);
    expect(await screen.findByText('quick order form of open')).toBeTruthy();
  });

  it('never shows a late answer in the conversation opened after it', async () => {
    let arrive = (_answer: object) => {};
    onSend = () => new Promise((resolve) => (arrive = resolve));
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    await open('هدى');
    write('سعر فلورا 500');
    send();
    await open('منى');
    write('رد منى');
    await act(async () => arrive({ data: { success: true, data: { id: 'm9', content: 'سعر فلورا 500', isFromCustomer: false, timestamp: at(0), type: 'text' } } }));
    await waitFor(() => expect(composer().value).toBe('رد منى'));
    expect(within(document.querySelector('.mp-chat') as HTMLElement).queryByText('سعر فلورا 500')).toBeNull();
  });

  it('names a company that did not answer, and stays quiet about one that refuses', async () => {
    failing = { b: 500 };
    await start();
    expect((await screen.findByRole('alert')).textContent).toContain('companiesMissing');
    cleanup();
    failing = { b: 403 };
    await start();
    await waitFor(() => expect(names()).toEqual(['منى', 'سعاد']));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes live messages of every company, and fetches a conversation it does not have yet', async () => {
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    act(() => live.feed.get('new_message')!({ id: 'm1', conversationId: 'b2', companyId: 'b', content: 'وصل الأوردر؟', isFromCustomer: true, timestamp: at(0) }));
    await waitFor(() => expect(names()[0]).toBe('هدى'));
    expect(list()[0].textContent).toContain('وصل الأوردر؟');

    vi.useFakeTimers();
    lists['b'] = [thread('b0', 'عميلة جديدة', 0), ...lists['b']];
    request.mockClear();
    act(() => live.feed.get('new_message')!({ id: 'm2', conversationId: 'b0', companyId: 'b', content: 'أول رسالة', isFromCustomer: true, timestamp: at(0) }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(4_100)));
    vi.useRealTimers();
    expect(calls('/conversations?').map(({ company }) => company)).toEqual(['b']);
    await waitFor(() => expect(names()).toContain('عميلة جديدة'));
  });

  it('leaves the list alone when another company than the one shown gets a message', async () => {
    localStorage.setItem('unified-inbox:company', 'a');
    await start();
    vi.useFakeTimers();
    request.mockClear();
    act(() => live.feed.get('new_message')!({ id: 'm3', conversationId: 'b2', companyId: 'b', content: 'x', isFromCustomer: true, timestamp: at(0) }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(30_000)));
    vi.useRealTimers();
    expect(calls('/conversations?')).toEqual([]);
  });

  it('never leaves the previous customer\'s messages under the next one\'s name', async () => {
    const answer = request.getMockImplementation()!;
    request.mockImplementation(async (method: string, url: string, body: object, config: Config) => {
      if (method === 'GET' && url.includes('/a1/messages')) return { data: { success: true, data: [{ id: 'x1', content: 'عنوان منى', isFromCustomer: true, timestamp: at(1), type: 'text' }], pagination: { totalPages: 1 } } };
      if (method === 'GET' && url.includes('/b2/messages')) throw { response: { status: 500, data: {} } };
      return answer(method, url, body, config);
    });
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    await open('منى');
    expect(await screen.findByText('عنوان منى')).toBeTruthy();
    await open('هدى');
    await waitFor(() => expect(screen.queryByText('عنوان منى')).toBeNull());
  });

  it('shows a sent reply once, though its live event comes first', async () => {
    const reply = { id: 'm5', content: 'تم الشحن', isFromCustomer: false, timestamp: at(0), type: 'text' };
    onSend = async () => {
      live.feed.get('new_message')!({ ...reply, conversationId: 'b2', companyId: 'b' });
      return { data: { success: true, data: reply } };
    };
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    await open('هدى');
    write('تم الشحن');
    send();
    await waitFor(() => expect(composer().value).toBe(''));
    expect(within(document.querySelector('.mp-chat') as HTMLElement).getAllByText('تم الشحن')).toHaveLength(1);
  });

  it('asks before marking the messages of every company as read', async () => {
    await start();
    await waitFor(() => expect(names()).toHaveLength(3));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const button = screen.getByRole('button', { name: 'unifiedInbox.markAllRead' });
    await waitFor(() => expect(button).toHaveProperty('disabled', false));
    fireEvent.click(button);
    expect(calls('read-all')).toEqual([]);
    confirm.mockReturnValue(true);
    fireEvent.click(button);
    await waitFor(() => expect(calls('read-all').map(({ company }) => company)).toEqual(['a', 'b']));
  });
});

describe('the inbox of someone with one company', () => {
  it('names no company, and listens on the shared connection', async () => {
    auth.user = { id: 'u', companyId: 'a', companies: [{ id: 'a', name: 'سوان' }] };
    await start();
    await open('منى');
    expect(screen.queryByRole('combobox', { name: 'unifiedInbox.company' })).toBeNull();
    expect(document.querySelector('.mp-list-row__company, .mp-chat-company')).toBeNull();
    expect(screen.getByText('catch up')).toBeTruthy();
    expect(live.shared).toHaveBeenCalled();
    expect(request.mock.calls.every(([, , , config]) => (config as Config)?._companyId === undefined)).toBe(true);
  });
});
