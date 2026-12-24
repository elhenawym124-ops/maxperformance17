import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QuickAskPage } from './QuickAskPage';

let push: Record<string, (payload: never) => void> = {};
const on = (name: string) => (callback: (payload: never) => void) => {
  push[name] = callback;
  return () => {};
};
const streamStart = vi.fn(async () => ({ success: true, requestId: 'r1' }));
const dismiss = vi.fn();
const continueInMain = vi.fn();
const notify = vi.fn();

beforeEach(() => {
  localStorage.clear();
  push = {};
  vi.clearAllMocks();
  Object.assign(window, {
    electronAPI: {
      agents: {
        list: async () => ({ success: true, agents: ['كريم', 'ندى'].map((name, i) => ({ id: `a${i}`, name, role: 'SHIPPING' })) }),
        sessions: async () => ({ success: true, sessions: [{ id: 'old', title: 'قديمة', updatedAt: '', messageCount: 1, preview: '', messages: [{ id: 'm', role: 'agent', text: 'رد قديم' }] }] }),
      },
      approvals: { list: async () => ({ success: true, approvals: [] }) },
      chat: { streamStart, onEvent: on('event'), onEnd: on('end') },
      quick: { dismiss, continueInMain, onDismiss: on('dismiss') },
      os: { notify },
    },
  });
});
afterEach(() => vi.restoreAllMocks());

const emit = (name: string, payload?: object) => act(async () => push[name](payload as never));
const ask = async () => {
  render(<QuickAskPage dark={false} />);
  fireEvent.change(await screen.findByLabelText('اكتب رسالة إلى كريم'), { target: { value: 'كام أوردر النهارده؟' } });
  fireEvent.click(screen.getByText('ندى'));
  const field = await screen.findByLabelText('اكتب رسالة إلى ندى');
  await act(async () => {});
  expect(field).toHaveValue('كام أوردر النهارده؟');
  fireEvent.keyDown(field, { key: 'Enter' });
  await waitFor(() => expect(streamStart).toHaveBeenCalled());
  await emit('event', { requestId: 'r1', event: { type: 'session_ready', sessionId: 's9' } });
};
const answer = async () => {
  await emit('event', { requestId: 'r1', event: { type: 'run_finished', reply: 'وصلت كلها', status: 'ok' } });
  await emit('end', { requestId: 'r1' });
};

it('asks the picked agent in a new conversation, answers in place, and carries on in the app', async () => {
  await ask();
  expect(streamStart.mock.calls[0]).toMatchObject([{ agentId: 'a1', message: 'كام أوردر النهارده؟', sessionId: undefined }]);
  await answer();
  expect(await screen.findByText('وصلت كلها')).toBeInTheDocument();
  expect(screen.queryByText('رد قديم')).toBeNull();
  expect(notify).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'فتح في البرنامج' }));
  expect(continueInMain).toHaveBeenCalledWith({ open: 'chat', agentId: 'a1', sessionId: 's9' });
});

it('put away while the agent works, it says when the answer is there and closes', async () => {
  await ask();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(dismiss).toHaveBeenLastCalledWith(true);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await answer();
  await waitFor(() => expect(notify).toHaveBeenCalledWith({ title: 'ندى رد عليك', body: 'كام أوردر النهارده؟', clickPayload: { open: 'chat', agentId: 'a1', sessionId: 's9' } }));
  expect(dismiss).toHaveBeenLastCalledWith(false);
});
