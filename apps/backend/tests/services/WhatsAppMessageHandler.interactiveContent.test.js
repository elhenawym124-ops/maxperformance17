jest.mock('../../services/sharedDatabase', () => ({
    getSharedPrismaClient: jest.fn()
}));

jest.mock('../../services/whatsapp/WhatsAppManager', () => ({
    getSession: jest.fn()
}));

jest.mock('../../services/whatsapp/WhatsAppSyncService', () => ({}));
jest.mock('../../services/whatsapp/providers/MetaCloudProvider', () => ({}));
jest.mock('../../services/whatsapp/WhatsAppReactionService', () => ({}));
jest.mock('../../services/socketService', () => ({ getIO: jest.fn() }));
jest.mock('../../utils/dbPermissionHelper', () => ({
    isPermissionError: jest.fn(() => false),
    getPermissionErrorMessage: jest.fn(() => 'permission error')
}));

const { __testing } = require('../../services/whatsapp/WhatsAppMessageHandler');

describe('WhatsAppMessageHandler v7 interactive/list content builders', () => {
    test('builds interactive native-flow buttons in the v7 content shape', () => {
        const content = __testing.buildInteractiveContent({
            text: 'Pick one',
            title: 'Title',
            footer: 'Footer',
            buttons: [
                { id: 'opt_a', text: 'Option A' },
                { type: 'cta_url', text: 'Open', url: 'https://example.com' },
                { type: 'cta_call', text: 'Call', phoneNumber: '+201000000000' },
                { type: 'cta_copy', text: 'Copy', code: 'SAVE10' }
            ]
        });

        expect(content.interactive.body).toBe('Pick one');
        expect(content.interactive.header).toEqual({ title: 'Title' });
        expect(content.interactive.footer).toBe('Footer');

        const [quick, url, call, copy] = content.interactive.nativeFlow.buttons;
        expect(quick).toEqual({
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({ display_text: 'Option A', id: 'opt_a' })
        });
        expect(url.name).toBe('cta_url');
        expect(JSON.parse(url.buttonParamsJson)).toMatchObject({ display_text: 'Open', url: 'https://example.com' });
        expect(call.name).toBe('cta_call');
        expect(copy.name).toBe('cta_copy');
    });

    test('builds a v7 list content object', () => {
        const sections = [{ title: 'Hot', rows: [{ id: 'tea', title: 'Tea', description: 'Black' }] }];
        const content = __testing.buildListContent({
            text: 'Choose a drink',
            buttonText: 'Menu',
            sections,
            options: { title: 'Drinks', footer: 'Cafe' }
        });

        expect(content).toEqual({
            list: {
                title: 'Drinks',
                body: 'Choose a drink',
                footer: 'Cafe',
                buttonText: 'Menu',
                sections
            }
        });
    });
});
