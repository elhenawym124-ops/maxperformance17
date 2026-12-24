import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { UpdateStatusPayload } from '@shared/contract';
import { useUpdater } from './useUpdater';

let push: (payload: UpdateStatusPayload) => void;
vi.mock('@/lib/desktopTransport', () => ({
  bridge: () => ({
    updates: {
      onStatus: (callback: typeof push) => {
        push = callback;
        return () => {};
      },
      check: async () => ({ success: false, error: 'offline' }),
    },
  }),
}));

it('keeps the install button when a check fails while a version is ready', async () => {
  const { result } = renderHook(() => useUpdater());
  await act(() => result.current.check());
  expect(result.current).toMatchObject({ stage: 'error', message: 'offline', checking: false });
  act(() => push({ stage: 'downloaded', version: '1.0.1' }));
  await act(() => result.current.check());
  expect(result.current).toMatchObject({ stage: 'downloaded', version: '1.0.1', checking: false });
});
