jest.mock("axios", () => ({
  post: jest.fn(),
}));

const mockQueryRawUnsafe = jest.fn();
const mockExecuteRawUnsafe = jest.fn().mockResolvedValue(1);
const mockFindUnique = jest.fn().mockResolvedValue(null);

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: () => ({
    systemSettings: { findUnique: mockFindUnique },
    $queryRawUnsafe: mockQueryRawUnsafe,
    $executeRawUnsafe: mockExecuteRawUnsafe,
  }),
}));

const axios = require("axios");
const aiImageController = require("../../controller/aiImageController");

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("aiImageController failover (OpenRouter low balance -> direct Gemini fallback)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFindUnique.mockResolvedValue(null);
    mockExecuteRawUnsafe.mockResolvedValue(1);
  });

  test("falls back to direct Google Gemini key when OpenRouter returns 402 insufficient balance", async () => {
    mockQueryRawUnsafe
      .mockResolvedValueOnce([
        { id: "or_1", apiKey: "sk-or-empty", name: "OpenRouter Primary", provider: "OPENROUTER" },
      ])
      .mockResolvedValueOnce([
        { id: "gem_1", apiKey: "AIza-direct-key", name: "Gemini Direct", provider: "GOOGLE" },
      ]);

    const lowBalanceErr = new Error("Request failed with status code 402");
    lowBalanceErr.response = {
      status: 402,
      data: { error: { message: "This request requires at least $1.00 in balance for image or video output." } },
    };

    const tinyPngB64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    axios.post
      .mockRejectedValueOnce(lowBalanceErr)
      .mockResolvedValueOnce({
        data: {
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: "image/png", data: tinyPngB64 } }],
              },
            },
          ],
          usageMetadata: { totalTokenCount: 120 },
        },
      });

    const req = {
      user: { companyId: "c_ribat_test" },
      body: {
        prompt: "Medical clinic booking ad creative",
        model: "google/gemini-3.1-flash-image",
        aspectRatio: "1:1",
      },
    };
    const res = makeRes();

    await aiImageController.generateImage(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.imageUrl).toMatch(/^\/uploads\/ai-images\/c_ribat_test\/.+\.png$/);
    expect(res.body.data.model).toBe("google/gemini-2.5-flash-image");
    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(axios.post.mock.calls[1][0]).toContain("generativelanguage.googleapis.com");
  });
});
