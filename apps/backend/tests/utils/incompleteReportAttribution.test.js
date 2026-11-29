const {
  classifyConversionChannel,
  isWhatsappCartDismissal,
} = require('../../utils/incompleteReportAttribution');

describe('incompleteReportAttribution', () => {
  test('separates whatsapp-confirm conversions from team and natural storefront conversions', () => {
    expect(classifyConversionChannel({ channel: 'whatsapp-confirm', employeeId: null })).toBe('whatsapp');
    expect(classifyConversionChannel({ channel: 'admin-convert', employeeId: 'emp-1' })).toBe('team');
    expect(classifyConversionChannel({ channel: 'auto-convert', employeeId: null })).toBe('team');
    expect(classifyConversionChannel({ channel: 'natural', employeeId: null })).toBe('natural');
    expect(classifyConversionChannel({ channel: 'natural', employeeId: 'emp-2' })).toBe('team');
  });

  test('identifies WhatsApp Bot cart dismissals separately from employee dismissals', () => {
    expect(isWhatsappCartDismissal({ employeeId: null, employeeName: 'WhatsApp Bot', note: 'ألغى العميل الطلب غير المكتمل عبر زر واتساب ❌' })).toBe(true);
    expect(isWhatsappCartDismissal({ employeeId: null, employeeName: null, note: 'ألغى عبر زر واتساب' })).toBe(true);
    expect(isWhatsappCartDismissal({ employeeId: 'emp-1', employeeName: 'WhatsApp Bot', note: 'زر واتساب' })).toBe(false);
    expect(isWhatsappCartDismissal({ employeeId: 'emp-2', employeeName: 'Menna Ayman', note: 'العميل لا يرد' })).toBe(false);
  });
});
