/** A customer asks the AI voice agent to cancel, while the call is running. */
const mockPrisma = {
  order: { findFirst: jest.fn() },
  guestOrder: { findFirst: jest.fn(), update: jest.fn() },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn((run) => run()),
}));
jest.mock('../../services/voice/voiceCallQueue', () => ({ suppressForOrder: jest.fn().mockResolvedValue({ count: 1 }) }));

const orderService = require('../../services/orderService');
const voiceCallQueue = require('../../services/voice/voiceCallQueue');
const { handleVoiceToolCall } = require('../../services/voice/voiceCallService');

const order = { id: 'ord_1', orderNumber: 'ORD-1', companyId: 'comp_1', status: 'PENDING', orderItems: [], total: 100 };
const cancel = (reason = 'غيّر رأيه') =>
  handleVoiceToolCall({ companyId: 'comp_1', orderId: 'ord_1', toolName: 'order_cancel', parameters: { reason } });

let updateOrder;
let updateGuest;
beforeEach(() => {
  mockPrisma.order.findFirst.mockReset().mockResolvedValue(order);
  mockPrisma.guestOrder.findFirst.mockReset().mockResolvedValue(null);
  voiceCallQueue.suppressForOrder.mockClear();
  // spyOn fails when the function does not exist, which is what went wrong here before.
  updateOrder = jest.spyOn(orderService, 'updateOrderStatus').mockResolvedValue({ ...order, status: 'CANCELLED', company: { turboApiKey: 'secret' } });
  updateGuest = jest.spyOn(orderService, 'updateGuestOrderStatus').mockResolvedValue({ id: 'g1', status: 'CANCELLED' });
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('cancels through the shared path, with the reason, and stops calling', async () => {
  const result = await cancel();
  expect(result).toMatchObject({ success: true, orderStatus: 'CANCELLED' });
  expect(updateOrder).toHaveBeenCalledWith(
    'ord_1', 'comp_1', 'CANCELLED', 'غيّر رأيه', 'SYSTEM_VOICE_CALL', 'مكالمة الذكاء الاصطناعي', null, false, { source: 'voice_bot' },
  );
  expect(voiceCallQueue.suppressForOrder).toHaveBeenCalledWith('comp_1', 'ORD-1');
  // The answer goes to the outside voice provider.
  expect(JSON.stringify(result)).not.toContain('secret');
});

test.each([
  ['the warehouse must answer', { ...order, status: 'PROCESSING', workflowStatus: 'pending' }],
  ['the company reviews late cancels', { ...order, status: 'PENDING_CANCELLATION' }],
])('does not tell the customer it is cancelled when %s', async (_name, answer) => {
  updateOrder.mockResolvedValue(answer);
  const result = await cancel();
  expect(result).toMatchObject({ success: true, orderStatus: 'PENDING_CANCELLATION' });
  expect(result.message).not.toContain('تم إلغاء');
});

test('a refusal and a fault are said in plain words', async () => {
  updateOrder.mockRejectedValueOnce(Object.assign(new Error('لا يمكن الانتقال من الحالة SHIPPED إلى CANCELLED'), { statusCode: 409 }));
  await expect(cancel()).resolves.toEqual({ success: false, error: 'الطلب في مرحلة لا تسمح بالإلغاء، برجاء التواصل مع خدمة العملاء' });
  updateOrder.mockRejectedValueOnce(new Error('connection lost at 10.0.0.1'));
  const fault = await cancel();
  expect(fault.success).toBe(false);
  expect(fault.error).not.toContain('10.0.0.1');
  expect(voiceCallQueue.suppressForOrder).not.toHaveBeenCalled();
});

test('a guest order keeps its history too', async () => {
  mockPrisma.order.findFirst.mockResolvedValue(null);
  mockPrisma.guestOrder.findFirst.mockResolvedValue({ id: 'g1', orderNumber: 'ORD-2', companyId: 'comp_1', status: 'pending', items: '[]' });
  await expect(cancel()).resolves.toMatchObject({ success: true, orderStatus: 'CANCELLED' });
  expect(updateGuest).toHaveBeenCalledWith(
    'g1', 'comp_1', 'CANCELLED', 'غيّر رأيه', 'SYSTEM_VOICE_CALL', 'مكالمة الذكاء الاصطناعي', null, { source: 'voice_bot' },
  );
  expect(mockPrisma.guestOrder.update).not.toHaveBeenCalled();
});

test('a parcel that has left is refused by the real rule for automatic channels', async () => {
  jest.spyOn(orderService, 'getPrisma').mockReturnValue({ orderStatusConfig: { findFirst: jest.fn().mockResolvedValue(null) } });
  await expect(orderService.validateConfiguredStatusTransition('comp_1', 'SHIPPED', 'CANCELLED', { source: 'voice_bot' }))
    .rejects.toMatchObject({ statusCode: 409 });
  await expect(orderService.validateConfiguredStatusTransition('comp_1', 'PENDING', 'CANCELLED', { source: 'voice_bot' }))
    .resolves.toBeUndefined();
});
