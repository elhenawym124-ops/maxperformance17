import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AppState } from '@/hooks/useAppState';
import { ErrorBoundary } from '@/components/shell/ErrorBoundary';
import { WorkspacePage } from './WorkspacePage';

const listeners: Record<string, (payload: never) => void> = {};
const on = (name: string) => (callback: (payload: never) => void) => {
  listeners[name] = callback;
  return () => {};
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
      approvals: { list: async () => ({ success: true, approvals }), onChanged: on('approvals') },
      os: { onNotificationClicked: on('clicked'), openExternal },
      window: { isMaximized: async () => false },
    },
  });
});

const open = async () => {
  const app = { user: { id: 'u', name: 'مدير' }, serverUrl: 'https://maxp.online', branding: null, version: '1' } as unknown as AppState;
  render(<WorkspacePage app={app} theme="light" paletteOpen={false} onPaletteOpen={() => {}} onPaletteClose={() => {}} onOpenSettings={() => {}} />);
  await screen.findByLabelText('اكتب رسالة إلى كريم');
};
const rail = () => within(screen.getByRole('navigation'));
const emit = (name: string, payload: object) => act(async () => listeners[name](payload as never));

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
  const bell = () => fireEvent.click(screen.getByLabelText('الموافقات'));
  bell();
  await screen.findByLabelText('اكتب رسالة إلى مروان');
  bell();
  await waitFor(() => expect(openExternal).toHaveBeenCalledWith('https://maxp.online/admin/agent-approvals'));
});

it('shows what an instruction edit would replace', async () => {
  approvals = [{ id: 'd', action_type: 'update_agent_instructions', action_args: { target: 'SOUL', mode: 'replace', content: 'النص الجديد' }, agentId: 'a0' }];
  await open();
  expect(await screen.findByText('النص القديم')).toBeInTheDocument();
  expect(screen.getByText('النص الجديد')).toBeInTheDocument();
});

it('says that only the latest conversations are listed', async () => {
  await open();
  fireEvent.click(rail().getByText('ندى'));
  expect(await screen.findByText('آخر 20 محادثة')).toBeInTheDocument();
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
