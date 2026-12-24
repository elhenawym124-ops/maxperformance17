/** Dictation takes a recording and nothing else: the transcriber itself would also fetch URLs and read files. */

jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => ({})) }));
jest.mock('../../services/voice/voiceSttService', () => ({ transcribeAudio: jest.fn() }));

const { transcribeAudio } = require('../../services/voice/voiceSttService');
const { transcribeDictation } = require('../../controller/aiSandboxController');

const RECORDING = 'data:audio/webm;codecs=opus;base64,AAAA';

async function call(audio) {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = data; return res; };
  await transcribeDictation({ user: { id: 'u1', companyId: 'company_1' }, body: { audio, companyId: 'company_2' } }, res);
  return res;
}

describe('transcribeDictation', () => {
  beforeEach(() => transcribeAudio.mockReset());

  test('returns the text of a recording, on the signed-in company account', async () => {
    transcribeAudio.mockResolvedValue({ text: ' كام أوردر النهارده ' });
    expect((await call(RECORDING)).body).toEqual({ success: true, text: 'كام أوردر النهارده' });
    expect(transcribeAudio).toHaveBeenCalledWith({ audioSource: Buffer.from('AAAA', 'base64'), mimeType: 'audio/webm', companyId: 'company_1' });
  });

  test.each(['data:audio/ogg;base64,\n/etc/passwd', 'data:audio/ogg;base64,http://169.254.169.254/latest'])(
    'never hands on text that could be read as a path or a URL: %j',
    async (audio) => {
      transcribeAudio.mockResolvedValue({ text: '' });
      await call(audio);
      for (const [{ audioSource }] of transcribeAudio.mock.calls) expect(Buffer.isBuffer(audioSource)).toBe(true);
    },
  );

  test.each([undefined, '', 'http://169.254.169.254/latest', '/etc/passwd', 'meta-media:1', 'data:text/html;base64,AAAA', 'data:audio/ogg;base64,', { url: 'http://x' }])(
    'refuses %p',
    async (audio) => {
      expect((await call(audio)).statusCode).toBe(400);
      expect(transcribeAudio).not.toHaveBeenCalled();
    },
  );

  test('says when it could not be transcribed', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    transcribeAudio.mockRejectedValue(new Error('down'));
    const res = await call(RECORDING);
    expect(res.statusCode).toBe(422);
    expect(res.body).toMatchObject({ success: false, code: 'VOICE_TRANSCRIPTION_FAILED' });
  });
});
