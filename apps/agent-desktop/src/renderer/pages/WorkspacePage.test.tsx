import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AppState } from '@/hooks/useAppState';
import { ErrorBoundary } from '@/components/shell/ErrorBoundary';
import { WorkspacePage } from './WorkspacePage';

const listeners: Record<string, Set<(payload: never) => void>> = {};
const on = (name: string) => (callback: (payload: never) => void) => {
  (listeners[name] ??= new Set()).add(callback);
  return () => listeners[name].delete(callback);
};
const openExternal = vi.fn();
let approvals: object[] = [];

beforeEach(() => {
  localStorage.clear();
  approvals = [];
  openExternal.mockClear();
  Element.prototype.scrollIntoView = vi.fn();
  Object.assign(window, {
    electronAPI: {
      app: { onServerReachable: on('reachable') },
      approvals: { list: async () => ({ success: true, approvals }), onChanged: on('approvals') },
      agents: {
        list: async () => ({ success: true, agents: ['كريم', 'ندى', 'مروان'].map((name, i) => ({ id: `a${i}`, name, role: 'SHIPPING' })) }),
        instructions: async () => ({ success: true, files: { SOUL: 'النص القديم', AGENTS: '', TOOLS: '', PERSONA: '' } }),
        sessions: async (id: string) => ({
          success: true,
          sessions: Array.from({ length: id === 'a1' ? 20 : 1 }, (_, i) => ({
            id: `s-${id}${i || ''}`,
            title: `محادثة ${id}`,
            updatedAt: new Date().toISOString(),
            messageCount: 0,
            preview: '',
            messages: [],
          })),
        }),
      },
      chat: { streamStart: async () => ({ success: true, requestId: 'r1' }), onEvent: on('event'), onEnd: on('end') },
      os: { onNotificationClicked: on('clicked'), openExternal },
      window: { isMaximized: async () => false },
    },
  });
});

const open = async () => {
  const app = { user: { id: 'u', name: 'مدير' }, serverUrl: 'https://maxp.online', branding: null, version: '1' } as unknown as AppState;
  render(<WorkspacePage app={app} paletteOpen={false} onPaletteOpenChange={() => {}} onOpenSettings={() => {}} />);
  await screen.findByLabelText('اكتب رسالة إلى كريم');
};
const rail = () => within(screen.getByRole('navigation'));
const emit = (name: string, payload: object) => act(async () => listeners[name].forEach((listener) => listener(payload as never)));

it('keeps an agent working while another one is open, and shows its reply on return', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('اكتب رسالة إلى كريم'), { target: { value: 'راجع الطلبات' } });
  fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));
  await screen.findByRole('button', { name: 'إيقاف' });
  await emit('event', { requestId: 'r1', event: { type: 'run_started', thread_id: 's-a0' } });

  fireEvent.click(rail().getByText('ندى'));
  await screen.findByLabelText('اكتب رسالة إلى ندى');
  expect(rail().getByRole('img', { name: 'يعمل الآن' })).toBeInTheDocument();

  fireEvent.click(rail().getByText('كريم'));
  expect(await screen.findByRole('button', { name: 'إيقاف' })).toBeInTheDocument();
  await emit('event', { requestId: 'r1', event: { type: 'run_finished', reply: 'راجعتها كلها', status: 'ok' } });
  await emit('end', { requestId: 'r1' });
  expect(await screen.findByText('راجعتها كلها')).toBeInTheDocument();
  await waitFor(() => expect(rail().queryByRole('img', { name: 'يعمل الآن' })).toBeNull());
});

it('the bell moves through the agents with waiting approvals, then to the ones nobody owns', async () => {
  approvals = ['a0', 'a2', null].map((agentId, i) => ({ id: `d${i}`, action_type: 'order_cancel', action_args: {}, agentId }));
  await open();
  const bell = () => fireEvent.click(screen.getByRole('button', { name: 'الموافقات' }));
  bell();
  expect(await screen.findByRole('complementary', { name: 'الموافقات' })).toBeInTheDocument();
  bell();
  await screen.findByLabelText('اكتب رسالة إلى مروان');
  bell();
  await waitFor(() => expect(openExternal).toHaveBeenCalledWith('https://maxp.online/admin/agent-approvals'));
});

it('shows what an instruction edit would replace', async () => {
  approvals = [{ id: 'd', action_type: 'update_agent_instructions', action_args: { target: 'SOUL', mode: 'replace', content: 'ردودك قصيرة' }, agentId: 'a0' }];
  await open();
  fireEvent.click(await screen.findByRole('button', { name: 'مراجعة' }));
  expect(await screen.findByText('النص القديم')).toBeInTheDocument();
  expect(screen.getByText('ردودك قصيرة')).toBeInTheDocument();
});

it('says that only the latest conversations are listed', async () => {
  await open();
  fireEvent.click(rail().getByText('ندى'));
  expect(await screen.findByText('عرض آخر 20')).toBeInTheDocument();
});

it('marks the agents that wait for a decision', async () => {
  await open();
  await emit('approvals', { count: 1, approvals: [{ id: 'd', action_type: 'order_cancel', agentId: 'a2' }] });
  expect(rail().getAllByRole('img', { name: 'بانتظار قرارك' })).toHaveLength(1);
  expect(screen.getByLabelText('موافقات بانتظارك: 1')).toBeInTheDocument();
});

it('opens a pinned conversation of another agent', async () => {
  localStorage.setItem('agent-studio:pins:u', JSON.stringify([{ agentId: 'a1', id: 's-a17', title: 'عروض الشتا' }]));
  await open();
  fireEvent.click(rail().getByText('عروض الشتا'));
  await screen.findByLabelText('اكتب رسالة إلى ندى');
  await waitFor(() => expect(rail().getByText('عروض الشتا').closest('button')).toHaveAttribute('aria-current', 'true'));
});

it('shortcuts follow the key, not the letter the Arabic layout puts on it', async () => {
  await open();
  expect(rail().getByText('كريم')).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'لا', code: 'KeyB', ctrlKey: true });
  expect(rail().queryByText('كريم')).toBeNull();
});

it('says when the server stopped answering', async () => {
  await open();
  await emit('reachable', false as never);
  expect(screen.getByText('الخادم لا يستجيب')).toBeInTheDocument();
});

it('a broken screen offers a reload instead of a blank window', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw new Error('boom');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('button', { name: 'إعادة التحميل' })).toBeInTheDocument();
});
