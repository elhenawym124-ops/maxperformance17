jest.mock('../../services/sharedDatabase', () => ({
    getSharedPrismaClient: jest.fn()
}));

const {
    normalizePhone,
    parsePhones,
    resolveSupportAlertPhones,
    buildTicketAlertText,
    sendSupportTicketWhatsAppAlert,
} = require('../../services/supportTicketAlertService');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');

describe('supportTicketAlertService', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getSharedPrismaClient.mockReturnValue({});
    });

    test('normalizes Egyptian local numbers to international format', () => {
        expect(normalizePhone('01555256213')).toBe('201555256213');
        expect(normalizePhone('+20 155 525 6213')).toBe('201555256213');
        expect(normalizePhone('00201555256213')).toBe('201555256213');
        expect(parsePhones('01555256213, 201111111111')).toEqual(['201555256213', '201111111111']);
    });

    test('env recipients override the configured support number', async () => {
        const recipients = await resolveSupportAlertPhones({
            SUPPORT_TICKET_WHATSAPP_PHONES: '01555256213, +201111111111',
        });
        expect(recipients).toEqual(['201555256213', '201111111111']);
    });

    test('builds a new-ticket message with Arabic category and priority labels', () => {
        const text = buildTicketAlertText({
            ticket: {
                ticketId: 'TKT-ABC-123',
                subject: 'مشكلة في ربط واتساب',
                category: 'TECHNICAL',
                priority: 'HIGH',
                companyId: 'comp_1',
            },
            user: { firstName: 'أحمد', lastName: 'علي', email: 'ahmed@example.com' },
            companyName: 'متجر تجريبي',
        });

        expect(text).toContain('تذكرة دعم جديدة');
        expect(text).toContain('TKT-ABC-123');
        expect(text).toContain('مشكلة في ربط واتساب');
        expect(text).toContain('دعم فني');
        expect(text).toContain('عالية');
        expect(text).toContain('متجر تجريبي');
        expect(text).toContain('https://maxp.online/support/tickets/TKT-ABC-123');
    });

    test('builds a customer-reply message with the latest message snippet', () => {
        const text = buildTicketAlertText({
            ticket: { ticketId: 'TKT-XYZ-999', subject: 'استفسار', category: 'INQUIRY' },
            user: { firstName: 'سارة' },
            kind: 'reply',
            messagePreview: 'لسه المشكلة موجودة',
        });

        expect(text).toContain('رد جديد على تذكرة دعم');
        expect(text).toContain('لسه المشكلة موجودة');
    });

    test('sends the alert to every resolved recipient', async () => {
        const deliverText = jest.fn().mockResolvedValue({ sent: true });
        const result = await sendSupportTicketWhatsAppAlert({
            ticket: { ticketId: 'TKT-1', subject: 'اختبار', companyId: 'comp_1' },
            user: { firstName: 'محمود' },
            companyName: 'شركة الاختبار',
            deps: { recipients: ['201555256213', '201111111111'], deliverText },
        });

        expect(deliverText).toHaveBeenCalledTimes(2);
        expect(deliverText.mock.calls.map(([args]) => args.phone)).toEqual(['201555256213', '201111111111']);
        expect(result.sent).toBe(true);
        expect(result.results).toHaveLength(2);
    });

    test('returns no_recipients when none are configured', async () => {
        const result = await sendSupportTicketWhatsAppAlert({
            ticket: { ticketId: 'TKT-2' },
            deps: { recipients: [], deliverText: jest.fn() },
        });

        expect(result).toEqual({ sent: false, reason: 'no_recipients', results: [] });
    });
});
