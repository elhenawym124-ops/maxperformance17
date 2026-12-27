// dev.maxp.online shares the production database, so these paths must stop
// before they read or write a merchant's session.
const mockGetSharedPrismaClient = jest.fn(() => {
  throw new Error("the development copy must not touch the database here");
});

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: mockGetSharedPrismaClient,
  safeQuery: jest.fn((op) => op()),
  executeWithRetry: jest.fn((op) => op()),
}));
jest.mock("../../services/socketService", () => ({ getIO: jest.fn(() => null) }));
jest.mock("../../services/whatsapp/DatabaseAuthState", () => ({
  useDatabaseAuthState: jest.fn(),
}));
jest.mock("@whiskeysockets/baileys", () => ({}));
jest.mock("../../config/redis", () => ({ host: "127.0.0.1", port: 6379 }));

const WhatsAppManager = require("../../services/whatsapp/WhatsAppManager");
const inboundQueue = require("../../services/aiReply/inboundQueue");

describe("development copy guards", () => {
  const previous = process.env.MAXP_DEV_COPY;

  beforeEach(() => {
    process.env.MAXP_DEV_COPY = "true";
    mockGetSharedPrismaClient.mockClear();
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.MAXP_DEV_COPY;
    else process.env.MAXP_DEV_COPY = previous;
  });

  test.each([
    ["createSession", ["s1", "c1"]],
    ["reconnectSession", ["s1", "c1"]],
    ["restoreAllSessions", []],
  ])("%s does nothing", async (name, args) => {
    await expect(WhatsAppManager[name](...args)).resolves.toBeNull();
    expect(mockGetSharedPrismaClient).not.toHaveBeenCalled();
  });

  test("the AI reply queue is off, and on again for the live server", () => {
    expect(inboundQueue.isQueueEnabled()).toBe(false);
    delete process.env.MAXP_DEV_COPY;
    expect(inboundQueue.isQueueEnabled()).toBe(true);
  });
});
