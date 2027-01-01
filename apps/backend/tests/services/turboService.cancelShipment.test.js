jest.mock('axios', () => ({
  post: jest.fn(),
}));

const axios = require('axios');
const TurboService = require('../../services/turboService');

describe('TurboService.cancelShipment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('retries with the next identifier when Turbo rejects the first search key as not found', async () => {
    axios.post
      .mockResolvedValueOnce({
        data: {
          success: 0,
          error_msg: 'Shipments not found',
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: 1,
          message: 'Cancelled successfully',
        },
      });

    const turboService = new TurboService('api-key', 'company-1');
    jest.spyOn(turboService, 'getMainClientCode').mockResolvedValue(37321);

    const result = await turboService.cancelShipment(['CODE-123', 'BAR-999']);

    expect(axios.post).toHaveBeenNthCalledWith(
      1,
      'https://platform.turbo.info/external-api/delete-order',
      expect.objectContaining({
        search_key: 'CODE-123',
      }),
      expect.any(Object),
    );
    expect(axios.post).toHaveBeenNthCalledWith(
      2,
      'https://platform.turbo.info/external-api/delete-order',
      expect.objectContaining({
        search_key: 'BAR-999',
      }),
      expect.any(Object),
    );
    expect(result).toMatchObject({
      success: true,
      shipmentId: 'BAR-999',
      status: 'cancelled',
    });
  });

  test('preserves raw shipment identifiers instead of coercing them with parseInt', async () => {
    axios.post.mockResolvedValue({
      data: {
        success: 1,
        message: 'Cancelled successfully',
      },
    });

    const turboService = new TurboService('api-key', 'company-1');
    jest.spyOn(turboService, 'getMainClientCode').mockResolvedValue(37321);

    await turboService.cancelShipment('00012345');

    expect(axios.post).toHaveBeenCalledWith(
      'https://platform.turbo.info/external-api/delete-order',
      expect.objectContaining({
        search_key: '00012345',
      }),
      expect.any(Object),
    );
  });

  const notFound = { data: { success: 0, error_msg: 'Shipments not found' } };
  const cancel = async (keys, search) => {
    axios.post.mockImplementation(async (url) => {
      if (url.endsWith('/delete-order')) return notFound;
      if (search instanceof Error) throw search;
      return { data: search };
    });
    const turboService = new TurboService('api-key', 'company-1');
    jest.spyOn(turboService, 'getMainClientCode').mockResolvedValue(37321);
    return turboService.cancelShipment(keys);
  };
  const found = (status_code, status) => ({ success: 'true', result: [{ code: '37406238', status_code, status }] });

  test('says confirmed only when Turbo deleted the waybill', async () => {
    axios.post.mockResolvedValue({ data: { success: 'true', message: 'Deleted Successfully' } });
    const turboService = new TurboService('api-key', 'company-1');
    jest.spyOn(turboService, 'getMainClientCode').mockResolvedValue(37321);
    expect(await turboService.cancelShipment('37406238')).toMatchObject({ success: true, confirmed: true });
  });

  test('a waybill Turbo cannot delete but still shows as waiting was deleted before', async () => {
    expect(await cancel(['37406238', 'ORD-1'], found('1', 'قيد الإنتظار'))).toMatchObject({ success: true, confirmed: true, alreadyDeleted: true });
  });

  test('does not call a parcel that left with Turbo cancelled', async () => {
    expect(await cancel('37406238', found('3', 'قيد التنفيذ بالفرع'))).toMatchObject({ success: false, code: 'WAYBILL_MOVED' });
  });

  test('does not call a waybill nobody can find cancelled, nor one it could not ask about', async () => {
    expect(await cancel('37406238', { success: 'false', message: 'Shipments not found' })).toMatchObject({ success: false, code: 'WAYBILL_NOT_FOUND' });
    expect(await cancel('37406238', new Error('timeout'))).toMatchObject({ success: false, code: 'WAYBILL_NOT_FOUND' });
  });
});
