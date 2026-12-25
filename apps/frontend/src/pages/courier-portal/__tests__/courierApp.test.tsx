// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const { store, api, toast } = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  api: { getRun: vi.fn(), getFailureReasons: vi.fn(), updateDeliveryAction: vi.fn(), syncDeliveryActions: vi.fn(), sendLocation: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

vi.mock('idb-keyval', () => ({
  get: async (key: string) => store.get(key),
  set: async (key: string, value: unknown) => void store.set(key, value),
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('../services/courierPortalApi', async (original) => ({
  ...(await original<typeof import('../services/courierPortalApi')>()),
  default: api,
  getCourierToken: () => 'token',
}));

import CourierRunPage from '../CourierRunPage';
import { LocationSharing } from '../LocationSharing';
import { enqueueAction, getQueuedActions, syncOfflineQueue } from '../services/offlineQueue';

const saved = (localId: string, extra = {}) => ({
  localId, runId: 'r1', shipmentId: 'p1', label: 'TRK-1 - منى', status: 'DELIVERED' as const, collectedAmount: 450, ...extra,
});
const refusal = (status: number, message = 'كود الاستلام غير صحيح') => ({ response: { status, data: { message } } });

beforeEach(() => {
  cleanup();
  store.clear();
  vi.clearAllMocks();
  api.getFailureReasons.mockResolvedValue({ success: true, data: [{ code: 'WRONG_ADDRESS', label: 'العنوان غلط' }] });
  api.syncDeliveryActions.mockResolvedValue([]);
  api.updateDeliveryAction.mockResolvedValue(undefined);
  api.getRun.mockResolvedValue({
    success: true,
    data: {
      id: 'r1', runNumber: 'RUN-1', otpRequired: false,
      shipments: [{ id: 'p1', order: null, trackingNumber: 'TRK-1', recipientName: 'منى', recipientPhone: '01055555555', codAmount: 450, status: 'OUT_FOR_DELIVERY' }],
    },
  });
});

describe('actions saved on the phone', () => {
  it('removes what was accepted, keeps what was refused with its reason, and keeps the rest to retry', async () => {
    for (const id of ['ok', 'refused', 'fault', 'unanswered']) await enqueueAction(saved(id, { shipmentId: id }));
    api.syncDeliveryActions.mockResolvedValue([
      { localId: 'ok', status: 'accepted' },
      { localId: 'refused', status: 'rejected', reason: 'الشحنة غير موجودة' },
      { localId: 'fault', status: 'rejected', retryable: true },
    ]);
    expect(await syncOfflineQueue()).toEqual({ synced: 1, refused: 1, waiting: 2 });
    expect((await getQueuedActions()).map((a) => [a.localId, a.refusedReason])).toEqual([
      ['refused', 'الشحنة غير موجودة'], ['fault', undefined], ['unanswered', undefined],
    ]);

    await syncOfflineQueue();
    expect(api.syncDeliveryActions.mock.calls[1][0].map((a: { localId: string }) => a.localId)).toEqual(['fault', 'unanswered']);
  });

  it('keeps everything when the server cannot be reached', async () => {
    await enqueueAction(saved('a'));
    api.syncDeliveryActions.mockRejectedValue(new Error('Network Error'));
    await expect(syncOfflineQueue()).rejects.toThrow();
    expect(await getQueuedActions()).toHaveLength(1);
  });

  it('keeps an action saved while a sync is running, and never runs two syncs at once', async () => {
    await enqueueAction(saved('first'));
    let answer: (value: unknown) => void = () => undefined;
    api.syncDeliveryActions.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const both = [syncOfflineQueue(), syncOfflineQueue()];
    await enqueueAction(saved('second', { shipmentId: 'p2' }));
    answer([{ localId: 'first', status: 'accepted' }]);
    await Promise.all(both);
    expect(api.syncDeliveryActions).toHaveBeenCalledTimes(1);
    expect((await getQueuedActions()).map((a) => a.localId)).toEqual(['second']);
  });
});

it('sends saved actions in small batches, and keeps what a dropped connection left behind', async () => {
  for (let i = 1; i <= 7; i++) await enqueueAction(saved(`a${i}`, { shipmentId: `a${i}` }));
  api.syncDeliveryActions
    .mockImplementationOnce(async (batch: { localId: string }[]) => batch.map((a) => ({ localId: a.localId, status: 'accepted' })))
    .mockRejectedValueOnce(new Error('Network Error'));
  await expect(syncOfflineQueue()).rejects.toThrow();
  expect(api.syncDeliveryActions.mock.calls.map(([batch]) => batch.length)).toEqual([5, 2]);
  expect((await getQueuedActions()).map((a) => a.localId)).toEqual(['a6', 'a7']);
});

describe('position sharing', () => {
  const withGeolocation = (getCurrentPosition: unknown) =>
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  const here = (done: (p: unknown) => void) => done({ coords: { latitude: 30.04, longitude: 31.23, accuracy: 9 } });

  it('reports the position and tells the courier it is visible', async () => {
    withGeolocation(vi.fn(here));
    api.sendLocation.mockResolvedValue(undefined);
    render(<LocationSharing runId="r1" />);
    expect(await screen.findByText(/موقعك ظاهر للإدارة/)).toBeTruthy();
    expect(api.sendLocation.mock.calls[0][0]).toEqual({ runId: 'r1', latitude: 30.04, longitude: 31.23, accuracy: 9 });
  });

  it('stops once the run is over, and when the page closes', async () => {
    vi.useFakeTimers();
    try {
      const ask = vi.fn(here);
      withGeolocation(ask);
      api.sendLocation.mockResolvedValueOnce(undefined).mockRejectedValueOnce(refusal(409));
      const { unmount } = render(<LocationSharing runId="r1" />);
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(screen.queryByText(/موقعك ظاهر/)).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
      expect(ask).toHaveBeenCalledTimes(2);
      unmount();

      api.sendLocation.mockResolvedValue(undefined);
      const second = render(<LocationSharing runId="r2" />);
      second.unmount();
      await vi.advanceTimersByTimeAsync(180_000);
      expect(ask).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says so when the permission is refused', async () => {
    withGeolocation((_ok: unknown, fail: (e: unknown) => void) => fail({ code: 1, PERMISSION_DENIED: 1 }));
    render(<LocationSharing runId="r1" />);
    expect(await screen.findByText(/فعّل إذن الموقع/)).toBeTruthy();
    expect(api.sendLocation).not.toHaveBeenCalled();
  });

  it('is not asked for when the company does not follow couriers', async () => {
    const ask = vi.fn(here);
    withGeolocation(ask);
    render(<MemoryRouter initialEntries={['/courier-portal/runs/r1']}><Routes><Route path="/courier-portal/runs/:id" element={<CourierRunPage />} /></Routes></MemoryRouter>);
    await screen.findByText('منى');
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('run page', () => {
  const open = async () => {
    render(
      <MemoryRouter initialEntries={['/courier-portal/runs/r1']}>
        <Routes><Route path="/courier-portal/runs/:id" element={<CourierRunPage />} /></Routes>
      </MemoryRouter>
    );
    await screen.findByText('منى');
  };
  const openSheet = async () => {
    await open();
    await act(async () => { fireEvent.click(screen.getByText('تحديث الحالة')); });
  };

  it('shows the recipient of a client parcel with a call link', async () => {
    await open();
    expect(screen.getByText('TRK-1')).toBeTruthy();
    expect(screen.getByTitle('اتصال هاتفي بالعميل').getAttribute('href')).toBe('tel:01055555555');
  });

  it('a refusal is shown as a refusal: nothing is saved and the sheet stays open', async () => {
    api.updateDeliveryAction.mockRejectedValue(refusal(400));
    await openSheet();
    fireEvent.click(screen.getByText('تأكيد التسليم والتحصيل'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('كود الاستلام غير صحيح'));
    expect(await getQueuedActions()).toEqual([]);
    expect(screen.getByText('تأكيد التسليم والتحصيل')).toBeTruthy();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it.each([['no answer', new Error('timeout')], ['a server fault', refusal(502)], ['an ended session', refusal(401)]])(
    'on %s the action is kept on the phone and marked on the parcel', async (_name, error) => {
      api.updateDeliveryAction.mockRejectedValue(error);
      await openSheet();
      fireEvent.click(screen.getByText('تأكيد التسليم والتحصيل'));
      expect(await screen.findByText('لم تُرسل بعد')).toBeTruthy();
      const [action] = await getQueuedActions();
      expect(action).toMatchObject({ status: 'DELIVERED', collectedAmount: 450, label: 'TRK-1 - منى' });
      // The same id went out with the first try, so the server can tell a repeat
      expect(api.updateDeliveryAction.mock.calls[0][2].localId).toBe(action?.localId);
    }
  );

  it('sends the failure reason the courier picked', async () => {
    await openSheet();
    fireEvent.click(screen.getByText('تعذر / مرتجع'));
    fireEvent.click(screen.getByText('تأكيد تعذر التسليم'));
    await waitFor(() => expect(api.updateDeliveryAction).toHaveBeenCalled());
    expect(api.updateDeliveryAction.mock.calls[0][2]).toMatchObject({ status: 'FAILED', failureReasonCode: 'WRONG_ADDRESS' });
  });

  it('asks for a photo when the company requires one, and sends it', async () => {
    const run = await api.getRun();
    api.getRun.mockResolvedValue({ ...run, data: { ...run.data, photoRequired: true } });
    // jsdom has no canvas or image decoding
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 2560; naturalHeight = 1920; decode = async () => undefined; });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
    const sizes: number[] = [];
    HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: (...a: number[]) => sizes.push(a[3]!, a[4]!) })) as never;
    HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,/9j/';

    await openSheet();
    fireEvent.click(screen.getByText('تعذر / مرتجع'));
    fireEvent.click(screen.getByText('تأكيد تعذر التسليم'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('التقط صورة الإثبات أولاً'));
    expect(api.updateDeliveryAction).not.toHaveBeenCalled();

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] } }); });
    expect(await screen.findByAltText('صورة الإثبات')).toBeTruthy();
    expect(sizes).toEqual([1280, 960]);
    fireEvent.click(screen.getByText('تأكيد تعذر التسليم'));
    await waitFor(() => expect(api.updateDeliveryAction).toHaveBeenCalled());
    expect(api.updateDeliveryAction.mock.calls[0][2]).toMatchObject({ status: 'FAILED', photo: 'data:image/jpeg;base64,/9j/' });
  });

  it('lists what the server refused, and a corrected action clears it', async () => {
    await enqueueAction(saved('a', { refusedReason: 'كود الاستلام غير صحيح' }));
    await open();
    expect(await screen.findByText('كود الاستلام غير صحيح')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText('تعديل')); });
    fireEvent.click(screen.getByText('تأكيد التسليم والتحصيل'));
    await waitFor(() => expect(screen.queryByText('كود الاستلام غير صحيح')).toBeNull());
    expect(await getQueuedActions()).toEqual([]);
  });
});
