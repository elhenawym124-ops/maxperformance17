'use strict';

const { isClientMessage, mapTurboTicketMessage } = require('../../services/shipping/adapters/turboTicketMessageMapper');

describe('turbo ticket message mapper', () => {
  test('numeric 1 from /log is the merchant message', () => {
    expect(isClientMessage({ is_client_message: 1 })).toBe(true);
    expect(mapTurboTicketMessage({ is_client_message: 1, content: 'استفسار' }).direction).toBe('OUTBOUND');
  });

  test('string "1" from /show is also the merchant message', () => {
    expect(isClientMessage({ is_client_message: '1' })).toBe(true);
    expect(isClientMessage({ is_client: '0' })).toBe(false);
    expect(mapTurboTicketMessage({ is_client_message: '0', content: 'رد الشركة' }).direction).toBe('INBOUND');
  });

  test('boolean and sender_type fallbacks', () => {
    expect(isClientMessage({ is_client: true })).toBe(true);
    expect(isClientMessage({ sender_type: 'client' })).toBe(true);
    expect(isClientMessage({ sender_type: 'agent' })).toBe(false);
    expect(isClientMessage({})).toBe(false);
    expect(isClientMessage(null)).toBe(false);
  });

  test('empty bodies are dropped', () => {
    expect(mapTurboTicketMessage({ is_client_message: 0, content: '   ' })).toBeNull();
    expect(mapTurboTicketMessage(null)).toBeNull();
  });

  test('mapping keeps body, author and time', () => {
    const at = '2026-12-03T11:40:00.000Z';
    const mapped = mapTurboTicketMessage({
      id: 991,
      is_client_message: 0,
      content: 'مواعيد العمل من ٩ ص إلى ٦ م',
      user_name: 'Turbo Support',
      created_at: at,
    });
    expect(mapped.externalId).toBe('991');
    expect(mapped.direction).toBe('INBOUND');
    expect(mapped.body).toContain('مواعيد العمل');
    expect(mapped.authorName).toBe('Turbo Support');
    expect(mapped.sentAt.toISOString()).toBe(at);
  });

  test('messages without ids still get a stable hash id', () => {
    const a = mapTurboTicketMessage({ is_client_message: 1, content: 'مرحبا', created_at: '2026-12-03T10:00:00.000Z' });
    const b = mapTurboTicketMessage({ is_client_message: 1, content: 'مرحبا', created_at: '2026-12-03T10:00:00.000Z' });
    expect(a.externalId).toBeTruthy();
    expect(a.externalId).toBe(b.externalId);
  });

  // Live ticket 3196889 (2026-12-20): /show carries `user` and no client flag at all.
  test('sender is recognised by identity when Turbo sends no flag', () => {
    const direction = (user, agentId) => mapTurboTicketMessage({ content: 'نص', user }, agentId).direction;
    expect(direction({ id: 46914, name: 'صاحب المتجر', username: null, email: 'owner@example.com' }, 98205)).toBe('OUTBOUND');
    expect(direction({ id: 98205, name: 'موظفة' }, 98205)).toBe('INBOUND');
    expect(direction({ id: 7, name: 'زميلة سابقة', email: 'x@turbo.info' }, 98205)).toBe('INBOUND');
    expect(direction({ id: 94084, username: 'ai_customer_service' }, 98205)).toBe('INBOUND');
  });
});
