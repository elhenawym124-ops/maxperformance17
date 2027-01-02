// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { TelegramSourceSettings } from '../components/TelegramSourceSettings';
import {
  TelegramSourceChannel,
  TelegramSourceState,
  marketplaceHubService,
} from '../../../services/marketplaceHubService';

vi.mock('../../../services/marketplaceHubService', () => ({
  marketplaceHubService: {
    getTelegramSource: vi.fn(),
    getTelegramSourceChannels: vi.fn(),
    saveTelegramSource: vi.fn(),
    deleteTelegramSource: vi.fn(),
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/components/common/ConfirmDialog', () => ({
  default: ({
    open,
    onConfirm,
    onCancel,
  }: {
    open: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }) =>
    open ? (
      <div>
        <button type="button" onClick={onConfirm}>
          تأكيد الاختبار
        </button>
        <button type="button" onClick={onCancel}>
          إلغاء الاختبار
        </button>
      </div>
    ) : null,
}));

const getSource = vi.mocked(marketplaceHubService.getTelegramSource);
const getChannels = vi.mocked(marketplaceHubService.getTelegramSourceChannels);
const saveSource = vi.mocked(marketplaceHubService.saveTelegramSource);
const deleteSource = vi.mocked(marketplaceHubService.deleteTelegramSource);

const ACCOUNT = { id: 'acc1', label: 'رقمي', phone: '•••1234', connected: true };
const SOURCE = {
  accountId: 'acc1',
  title: 'قناتي القديمة',
  username: 'old_channel',
  updatedAt: '2027-01-01T00:00:00Z',
};

const renderSettings = () =>
  render(
    <MemoryRouter>
      <TelegramSourceSettings />
    </MemoryRouter>,
  );

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('TelegramSourceSettings', () => {
  afterEach(cleanup);
  beforeEach(() => {
    getSource.mockReset();
    getChannels.mockReset();
    saveSource.mockReset();
    deleteSource.mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it('shows the no-number line and the link when no Telegram number is linked', async () => {
    getSource.mockResolvedValue({ source: null, accounts: [] });
    renderSettings();
    expect(await screen.findByText('قناة تيليجرام للمنتجات')).toBeTruthy();
    expect(await screen.findByText('لا يوجد رقم تيليجرام مربوط')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ربط رقم' }).getAttribute('href')).toBe(
      '/telegram-userbot',
    );
    expect(getChannels).not.toHaveBeenCalled();
  });

  it('shows loading while the source request is in flight', async () => {
    const pending = deferred<TelegramSourceState>();
    getSource.mockReturnValue(pending.promise);
    renderSettings();
    expect(screen.getByText('جاري التحميل...')).toBeTruthy();
    pending.resolve({ source: null, accounts: [] });
    expect(await screen.findByText('لا يوجد رقم تيليجرام مربوط')).toBeTruthy();
  });

  it('loads channels only when choosing, filters them, and saves the picked channel', async () => {
    getSource
      .mockResolvedValueOnce({ source: SOURCE, accounts: [ACCOUNT] })
      .mockResolvedValueOnce({
        source: { accountId: 'acc1', title: 'جروب موردين', username: null, updatedAt: 'x' },
        accounts: [ACCOUNT],
      });
    getChannels.mockResolvedValue([
      { id: 'ch1', title: 'قناة الأزياء', username: 'fashion', kind: 'channel' },
      { id: 'ch2', title: 'جروب موردين', username: null, kind: 'group' },
    ]);
    saveSource.mockResolvedValue({
      accountId: 'acc1',
      title: 'جروب موردين',
      username: null,
      updatedAt: 'x',
    });

    renderSettings();
    expect(await screen.findByText('قناتي القديمة')).toBeTruthy();
    expect(screen.getByText('@old_channel')).toBeTruthy();
    expect(getChannels).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'تغيير' }));
    await waitFor(() => expect(getChannels).toHaveBeenCalledWith('acc1'));
    expect(screen.queryByLabelText('رقم تيليجرام')).toBeNull();
    expect(await screen.findByText('قناة الأزياء')).toBeTruthy();
    expect(screen.getByText('جروب')).toBeTruthy();
    expect(getChannels).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('ابحث في القنوات'), {
      target: { value: 'موردين' },
    });
    expect(screen.queryByText('قناة الأزياء')).toBeNull();
    expect(screen.getByText('جروب موردين')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /جروب موردين/ }));
    const saveButton = screen.getByRole('button', { name: 'حفظ' }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(false);
    fireEvent.click(saveButton);
    await waitFor(() => expect(saveSource).toHaveBeenCalledWith({ accountId: 'acc1', chatId: 'ch2' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await waitFor(() => expect(getSource).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('جروب موردين')).toBeTruthy();
  });

  it('shows the account select for many numbers and ignores stale channel responses', async () => {
    const secondAccount = { id: 'acc2', label: 'رقم تاني', phone: '•••5678', connected: true };
    getSource.mockResolvedValue({ source: null, accounts: [ACCOUNT, secondAccount] });
    const first = deferred<TelegramSourceChannel[]>();
    const second = deferred<TelegramSourceChannel[]>();
    getChannels.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    renderSettings();
    const choose = await screen.findByRole('button', { name: 'اختيار قناة' });
    expect(getChannels).not.toHaveBeenCalled();
    fireEvent.click(choose);
    await waitFor(() => expect(getChannels).toHaveBeenCalledWith('acc1'));
    const select = screen.getByLabelText('رقم تيليجرام') as HTMLSelectElement;
    expect(select.value).toBe('acc1');
    fireEvent.change(select, { target: { value: 'acc2' } });
    await waitFor(() => expect(getChannels).toHaveBeenCalledWith('acc2'));

    second.resolve([{ id: 'ch2', title: 'قناة تانية', username: null, kind: 'channel' }]);
    expect(await screen.findByText('قناة تانية')).toBeTruthy();
    first.resolve([{ id: 'ch1', title: 'قناة قديمة', username: null, kind: 'channel' }]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText('قناة قديمة')).toBeNull();
    expect(screen.getByText('قناة تانية')).toBeTruthy();
  });

  it('links to link the number again when the account is not connected', async () => {
    getSource.mockResolvedValue({
      source: null,
      accounts: [{ ...ACCOUNT, connected: false }],
    });
    renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'اختيار قناة' }));
    expect(await screen.findByText('الرقم ده محتاج إعادة ربط.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ربط الرقم' }).getAttribute('href')).toBe(
      '/telegram-userbot',
    );
    expect(getChannels).not.toHaveBeenCalled();
  });

  it('shows the load error message and retries', async () => {
    getSource
      .mockRejectedValueOnce({ response: { data: { message: 'السيرفر وقع' } } })
      .mockResolvedValueOnce({ source: SOURCE, accounts: [ACCOUNT] });
    renderSettings();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('السيرفر وقع');
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(await screen.findByText('قناتي القديمة')).toBeTruthy();
  });

  it('shows the channel error message and retries loading channels', async () => {
    getSource.mockResolvedValue({ source: SOURCE, accounts: [ACCOUNT] });
    getChannels
      .mockRejectedValueOnce({ response: { data: { message: 'تعذر جلب القنوات' } } })
      .mockResolvedValueOnce([{ id: 'ch1', title: 'قناة الأزياء', username: null, kind: 'channel' }]);
    renderSettings();
    await screen.findByText('قناتي القديمة');
    fireEvent.click(screen.getByRole('button', { name: 'تغيير' }));
    expect(await screen.findByText('تعذر جلب القنوات')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(await screen.findByText('قناة الأزياء')).toBeTruthy();
  });

  it('removes the channel after confirmation', async () => {
    getSource
      .mockResolvedValueOnce({ source: SOURCE, accounts: [ACCOUNT] })
      .mockResolvedValueOnce({ source: null, accounts: [] });
    deleteSource.mockResolvedValue({ removed: true });
    renderSettings();
    await screen.findByText('قناتي القديمة');
    fireEvent.click(screen.getByRole('button', { name: 'إزالة قناة تيليجرام' }));
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الاختبار' }));
    await waitFor(() => expect(deleteSource).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(await screen.findByText('لا يوجد رقم تيليجرام مربوط')).toBeTruthy();
  });
});
