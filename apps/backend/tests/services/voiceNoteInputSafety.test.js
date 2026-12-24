/**
 * Voice notes in chat requests: the server takes the recording itself and never fetches a URL,
 * opens a file or downloads Meta media because a request body named one.
 * Internal callers (WhatsApp, Messenger, Telegram) still can. No network: axios is mocked.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');

jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('../../middleware/subdomainMiddleware', () => ({
  extractSubdomainMiddleware: (req, _res, next) => { req.company = { id: 'company-1' }; next(); },
  requireCompany: (_req, _res, next) => next(),
}));
jest.mock('../../services/voice/voiceCredentialResolver', () => ({
  resolveVoiceKeys: jest.fn(async (_companyId, provider) => (provider === 'GROQ' ? [{ apiKey: 'test', source: 'test' }] : [])),
}));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({
    $queryRawUnsafe: jest.fn(async () => []),
    whatsAppMessage: { findFirst: jest.fn(async () => ({ sessionId: 's1', mediaUrl: 'meta-media:123' })) },
    whatsAppSession: { findUnique: jest.fn(async () => ({ metaAccessToken: 'meta-token' })) },
  })),
}));
jest.mock('../../services/aiSdkClient', () => ({ sendChatMessage: jest.fn(async () => ({ reply: 'ok', status: 'ok' })) }));
jest.mock('../../services/aiServiceAdminClient', () => ({
  chatWithAgent: jest.fn(async () => ({ status: 'ok', reply: 'ok', tool_calls: [] })),
  getAgentRuntimeTools: jest.fn(async () => null),
  getAgent: jest.fn(async () => null),
}));
jest.mock('../../services/agentStudioSessionService', () => ({
  getSession: jest.fn(async () => null),
  saveSession: jest.fn(async () => true),
  appendMessage: jest.fn(async () => true),
}));
jest.mock('../../services/aiSessionService', () => ({
  appendMessage: jest.fn(async () => true),
  getHistory: jest.fn(async () => null),
}));

const axios = require('axios');
const aiSdkClient = require('../../services/aiSdkClient');
const agentStudioSessionService = require('../../services/agentStudioSessionService');
const aiSessionService = require('../../services/aiSessionService');
const { fetchAudioBuffer, transcribeAudio } = require('../../services/voice/voiceSttService');

const BYTES = Buffer.from('a short recording');
const RECORDING = `data:audio/webm;codecs=opus;base64,${BYTES.toString('base64')}`;

const app = express();
app.use(express.json());
app.use('/public', require('../../routes/publicWidgetChatRoutes'));
app.use((req, _res, next) => { req.user = { id: 'user-1', companyId: 'company-1', role: 'COMPANY_ADMIN' }; next(); });
app.post('/copilot', require('../../controller/aiAgentChatController').sendMessage);
app.post('/agents/:agentId/chat', require('../../controller/aiSandboxController').sendAgentChatMessage);

const ENDPOINTS = [['guest widget', '/public/chat'], ['dashboard copilot', '/copilot'], ['agent chat', '/agents/a1/chat']];

// Real files, and a Meta session with a token: without the check each of these sources would be read.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-note-'));
const secretFile = path.join(dir, 'secret.ogg');
fs.writeFileSync(secretFile, 'secret');
fs.mkdirSync(path.join(dir, 'uploads'));
fs.writeFileSync(path.join(dir, 'uploads', 'a.ogg'), BYTES);
const backendDir = path.join(__dirname, '..', '..');

const REFUSED = [
  ['an internal URL', 'http://169.254.169.254/latest/meta-data/a.ogg'],
  ['an external URL', 'https://example.com/a.ogg'],
  ['an /uploads URL', 'https://example.com/uploads/a.ogg'],
  ['an absolute path', secretFile],
  ['an /uploads path', '/uploads/a.ogg'],
  ['a Meta media id', 'meta-media:123'],
  ['a path hidden in a data URL', 'data:audio/x,/../../package.json'],
  ['a path hidden in a base64 data URL', 'data:audio/ogg;base64,\n/../../package.json'],
];

/** One entry per provider call: did it carry the recording? */
const sentAudio = () => axios.post.mock.calls.map(([, form]) => form.getBuffer().includes(BYTES));

beforeEach(() => {
  jest.clearAllMocks();
  for (const level of ['log', 'warn', 'error']) jest.spyOn(console, level).mockImplementation(() => {});
  jest.spyOn(process, 'cwd').mockReturnValue(dir); // where /uploads is looked up
  axios.get.mockReset();
  axios.post.mockResolvedValue({ data: { text: 'عايز اطلب' } });
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe.each(ENDPOINTS)('%s', (_name, url) => {
  test.each(REFUSED)('refuses %s', async (_label, source) => {
    for (const body of [
      { audio: source },
      { audio: { url: source } },
      { attachments: [{ type: 'audio', url: source }] },
      { attachments: [{ type: 'audio', dataUrl: source }] },
    ]) {
      const res = await request(app).post(url).send({ message: 'hi', ...body });
      expect(res.status).toBe(422);
    }
    expect(axios.get).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test.each([
    ['audio', { audio: RECORDING }],
    ['an attachment', { attachments: [{ type: 'audio', mimeType: 'audio/webm', dataUrl: RECORDING }] }],
    ['a base64 attachment', { attachments: [{ type: 'audio', mimeType: 'audio/webm', base64Data: BYTES.toString('base64') }] }],
    // What browsers send for a file type they do not know, such as .opus on Windows.
    ['an untyped recording', { attachments: [{ type: 'audio', dataUrl: RECORDING.replace('audio/webm;codecs=opus', 'application/octet-stream') }] }],
  ])('still transcribes a recording sent as %s', async (_label, body) => {
    const res = await request(app).post(url).send(body);
    expect(res.status).toBe(200);
    expect(sentAudio()).toEqual([true]);
    const messages = [aiSdkClient.sendChatMessage, agentStudioSessionService.appendMessage, aiSessionService.appendMessage]
      .flatMap((fn) => fn.mock.calls);
    expect(JSON.stringify(messages)).toContain('عايز اطلب');
  });
});

test('a guest is not shown the provider error', async () => {
  axios.post.mockRejectedValue(new Error('Incorrect API key provided: gsk_abc'));
  const res = await request(app).post('/public/chat').send({ audio: RECORDING });
  expect(res.status).toBe(422);
  expect(res.body.code).toBe('VOICE_TRANSCRIPTION_FAILED');
  expect(JSON.stringify(res.body)).not.toMatch(/API key|providers failed/);
});

describe('internal callers', () => {
  test('a provider URL is still downloaded', async () => {
    axios.get.mockResolvedValue({ data: BYTES, headers: { 'content-type': 'audio/mpeg' } });
    const { text } = await transcribeAudio({ audioSource: 'https://cdn.example.com/voice.mp3', companyId: 'company-1' });
    expect(text).toBe('عايز اطلب');
    expect(axios.get).toHaveBeenCalledWith('https://cdn.example.com/voice.mp3', expect.anything());
    expect(sentAudio()).toEqual([true]);
  });

  test('stored files are still read, by /uploads path, /uploads URL or absolute path', async () => {
    for (const source of ['/uploads/a.ogg', 'https://example.com/uploads/a.ogg', path.join(dir, 'uploads', 'a.ogg')]) {
      expect((await fetchAudioBuffer(source)).buffer.equals(BYTES)).toBe(true);
    }
    expect(axios.get).not.toHaveBeenCalled();
  });

  test('Meta media is still downloaded', async () => {
    axios.get
      .mockResolvedValueOnce({ data: { url: 'https://lookaside.fbsbx.com/x', mime_type: 'audio/ogg' } })
      .mockResolvedValueOnce({ data: BYTES });
    const { buffer } = await fetchAudioBuffer('meta-media:123', { sessionId: 's1' });
    expect(buffer.equals(BYTES)).toBe(true);
    expect(axios.get.mock.calls[0][0]).toMatch(/^https:\/\/graph\.facebook\.com\/.+\/123$/);
  });

  test('a malformed data URL never becomes a file path', async () => {
    expect(fs.existsSync(path.resolve(backendDir, 'data:audio/x,/../../package.json'))).toBe(true);
    for (const source of ['data:audio/x,/../../package.json', 'data:audio/ogg;base64,\n/../../package.json']) {
      await expect(fetchAudioBuffer(source)).rejects.toThrow('Invalid audio data URL');
    }
  });
});
