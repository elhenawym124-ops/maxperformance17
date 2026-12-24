import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useAppState } from './useAppState';

const switchTo = vi.fn();
let brandings: Array<(name: string) => void> = [];

beforeEach(() => {
  brandings = [];
  switchTo.mockReset();
  Object.assign(window, {
    electronAPI: {
      auth: {
        getState: async () => ({ isLoggedIn: true, user: { id: 'u', companyId: 'c1', companyName: 'سوان' }, serverUrl: '' }),
        onExpired: () => () => {},
      },
      settings: { get: async () => ({}) },
      app: { getVersion: async () => '1', isShortcutActive: async () => true },
      branding: { get: () => new Promise((resolve) => brandings.push((name) => resolve({ success: true, branding: { name } }))) },
      companies: {
        list: async () => ({ success: true, companies: [{ id: 'c1', name: 'سوان', logo: null }, { id: 'c2', name: 'فلورا', logo: null }] }),
        switchTo,
      },
    },
  });
});

const start = async () => {
  const { result } = renderHook(() => useAppState());
  await waitFor(() => expect(result.current.companies).toHaveLength(2));
  return result;
};

it('shows the new company, not a late answer about the previous one', async () => {
  switchTo.mockResolvedValue({ success: true, user: { id: 'u', companyId: 'c2', companyName: 'فلورا' } });
  const app = await start();
  await act(() => app.current.switchCompany('c2'));
  expect(app.current.user?.companyId).toBe('c2');
  await act(async () => brandings[1]('فلورا'));
  await act(async () => brandings[0]('سوان'));
  expect(app.current.branding?.name).toBe('فلورا');
});

it('stays in the open company when the server refuses', async () => {
  switchTo.mockResolvedValue({ success: false, error: 'حساب الشركة غير مفعل' });
  const app = await start();
  await act(() => app.current.switchCompany('c2'));
  expect(app.current.user?.companyId).toBe('c1');
  expect(app.current.switching).toBe(false);
});
