const fs = require('fs');

jest.mock('dotenv', () => ({ config: jest.fn() }));
jest.mock('../../services/telegramAlertService', () => ({ botToken: 'token', chatIds: ['1', '2'] }));

const { buildMessage, main, STATE_FILE } = require('../../scripts/notify_live_update');

const commit = (name, message, parents = 1) => ({
    commit: { author: { name }, message },
    parents: Array(parents).fill({}),
});

describe('notify_live_update', () => {
    test('groups changes by author and leaves out merges and commit bodies', () => {
        const text = buildMessage([
            commit('Mokhtar', 'feat: a\n\nlong body'),
            commit('Shrouk', 'fix: b'),
            commit('Mokhtar', 'Merge main into dev', 2),
            commit('Mokhtar', 'fix: c'),
        ], 'https://example.test');
        expect(text).toContain('عدد التعديلات: 3');
        expect(text).toContain('👤 Mokhtar (2)\n• feat: a\n• fix: c');
        expect(text).toContain('👤 Shrouk (1)\n• fix: b');
        expect(text).not.toMatch(/Merge|long body/);
    });

    test('returns nothing for merges only, and stays under the Telegram limit', () => {
        expect(buildMessage([commit('Mokhtar', 'Merge', 2)], 'u')).toBeNull();
        const long = buildMessage(Array(250).fill(commit('Mokhtar', 'x'.repeat(80))), 'https://example.test');
        expect(long.length).toBeLessThanOrEqual(4096);
        expect(long).toMatch(/https:\/\/example\.test$/);
    });

    describe('sending', () => {
        let write;
        const reply = (ok, body) => ({ ok, status: ok ? 200 : 400, json: async () => body });

        beforeEach(() => {
            jest.spyOn(fs, 'existsSync').mockImplementation((file) => file === STATE_FILE);
            jest.spyOn(fs, 'readFileSync').mockReturnValue('saved\n');
            write = jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
        });
        afterEach(() => jest.restoreAllMocks());

        test('starts from the last announced commit, sends to every chat, then saves', async () => {
            global.fetch = jest.fn()
                .mockResolvedValueOnce(reply(true, { commits: [commit('Mokhtar', 'fix: a')] }))
                .mockResolvedValue(reply(true, { ok: true }));
            await main(['fallback', 'live']);
            expect(fetch.mock.calls[0][0]).toMatch(/compare\/saved\.\.\.live$/);
            expect(fetch.mock.calls.slice(1).map(([, o]) => JSON.parse(o.body).chat_id)).toEqual(['1', '2']);
            expect(write).toHaveBeenCalledWith(STATE_FILE, 'live');
        });

        test('keeps the old commit when Telegram refuses, without leaking the token', async () => {
            global.fetch = jest.fn()
                .mockResolvedValueOnce(reply(true, { commits: [commit('Mokhtar', 'fix: a')] }))
                .mockResolvedValue(reply(false, { description: 'chat not found' }));
            await expect(main(['fallback', 'live'])).rejects.toThrow(/^HTTP 400: chat not found$/);
            expect(write).not.toHaveBeenCalled();
        });
    });
});
