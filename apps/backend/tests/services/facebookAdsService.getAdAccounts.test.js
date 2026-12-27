// transform: {} في jest.config يعطّل hoisting لـ jest.mock — لازم يسبق require
jest.mock("axios", () => {
  const mock = {
    get: jest.fn(),
    post: jest.fn(),
    delete: jest.fn(),
    request: jest.fn(),
    interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
  };
  mock.create = jest.fn(() => mock);
  mock.default = mock;
  return mock;
});
jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(),
}));

const axios = require("axios");

const FacebookAdsService = require("../../services/facebookAdsService");

describe("FacebookAdsService.getAdAccounts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("falls back to minimal fields when business_management fields are blocked", async () => {
    axios.get
      .mockRejectedValueOnce({
        response: {
          data: {
            error: {
              message:
                "(#100) Requires business_management permission to access the field.",
            },
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: [
            {
              id: "act_740961211416460",
              name: "swan-1",
              account_id: "740961211416460",
              currency: "EGP",
            },
          ],
        },
      });

    const service = new FacebookAdsService("token");
    const result = await service.getAdAccounts();

    expect(result.success).toBe(true);
    expect(result.data).toEqual([
      expect.objectContaining({
        account_id: "740961211416460",
        name: "swan-1",
      }),
    ]);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(axios.get.mock.calls[0][1].params.fields).toContain("business");
    expect(axios.get.mock.calls[0][1].params.fields).toContain(
      "funding_source_details",
    );
    expect(axios.get.mock.calls[0][1].params.fields).toContain("balance");
    expect(axios.get.mock.calls[0][1].params.fields).toContain("spend_cap");
    expect(axios.get.mock.calls[1][1].params.fields).toBe(
      "id,name,account_id,account_status,currency,timezone_name,amount_spent,balance,spend_cap",
    );
  });

  test("falls back to core fields (no billing) on Graph code 2 for System User tokens", async () => {
    axios.get
      .mockRejectedValueOnce({
        response: { data: { error: { code: 2, message: "An unexpected error has occurred." } } },
      })
      .mockResolvedValueOnce({
        data: { data: [{ id: "act_633814422153415", name: "CodeTreps New", account_id: "633814422153415" }] },
      });

    const service = new FacebookAdsService("token");
    const result = await service.getAdAccounts();

    expect(result.success).toBe(true);
    expect(result.data[0].account_id).toBe("633814422153415");
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(axios.get.mock.calls[1][1].params.fields).toBe(
      "id,name,account_id,account_status,currency,timezone_name,business",
    );
  });

  test("getAdAccount requests rich billing fields and falls back to minimal on permission error", async () => {
    axios.get
      .mockRejectedValueOnce({
        response: { data: { error: { code: 2, message: "An unexpected error has occurred." } } },
      })
      .mockResolvedValueOnce({
        data: { id: "act_1655883795917522", name: "swan-2", account_id: "1655883795917522", currency: "EGP" },
      });

    const service = new FacebookAdsService("token");
    const result = await service.getAdAccount("1655883795917522");

    expect(result.success).toBe(true);
    expect(result.data.account_id).toBe("1655883795917522");
    expect(axios.get.mock.calls[0][1].params.fields).toContain("funding_source_details");
    expect(axios.get.mock.calls[1][1].params.fields).toBe(
      "id,name,account_id,account_status,currency,timezone_name,amount_spent,balance,spend_cap",
    );
  });
});
