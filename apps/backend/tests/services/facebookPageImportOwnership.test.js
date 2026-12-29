const mockPage = { update: jest.fn(), upsert: jest.fn() };
jest.mock("axios");
jest.mock("../../services/sharedDatabase", () => ({ getSharedPrismaClient: () => ({ facebookPage: mockPage }) }));
jest.mock("../../services/facebookPageAccessService", () => ({ checkPagesOfFacebookUser: jest.fn() }));
jest.mock("../../controller/webhookController", () => ({ invalidateFacebookPageCache: jest.fn() }));

const axios = require("axios");
const { processSinglePage } = require("../../services/facebookPageImportQueue");

const run = (existingPageInDB) =>
  processSinglePage({
    page: { id: "p1", name: "Page", access_token: "new-token" },
    existingPageInDB,
    companyId: "company-b",
    appKey: "primary",
    accountConnectionId: "acc-1",
  });
const owned = { pageId: "p1", companyId: "company-a", status: "connected", pageAccessToken: "old-token", disconnectedAt: null };

beforeEach(() => {
  jest.clearAllMocks();
  // Every question to Meta about the old token fails, as with a dead token or a timeout.
  axios.get.mockRejectedValue(new Error("timeout"));
});

test.each([
  ["working", owned],
  ["refused by Meta", { ...owned, disconnectedAt: new Date() }],
  ["without a token", { ...owned, pageAccessToken: "" }],
])("a page of another company stays there: %s", async (_name, existing) => {
  const result = await run(existing);
  expect(result).toMatchObject({
    outcome: "skipped",
    skipped: { reason: "already_connected_to_another_company", connectedCompanyId: "company-a" },
  });
  expect(mockPage.update).not.toHaveBeenCalled();
  expect(mockPage.upsert).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

test("a page its company unlinked can join another company", async () => {
  expect((await run({ ...owned, status: "disconnected" })).outcome).toBe("saved");
  expect(mockPage.upsert.mock.calls[0][0].update).toMatchObject({ companyId: "company-b", status: "connected" });
});

test("the owner relinks its own refused page, and a new page is saved", async () => {
  expect((await run({ ...owned, companyId: "company-b", disconnectedAt: new Date() })).outcome).toBe("saved");
  expect(mockPage.update.mock.calls[0][0].data).toMatchObject({ pageAccessToken: "new-token", disconnectedAt: null });
  expect((await run(undefined)).outcome).toBe("saved");
});
