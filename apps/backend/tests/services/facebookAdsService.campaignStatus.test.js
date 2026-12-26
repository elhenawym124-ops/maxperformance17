const FacebookAdsService = require("../../services/facebookAdsService");

test("campaigns can be asked for by status, and are not filtered otherwise", async () => {
  const service = Object.create(FacebookAdsService.prototype);
  service.fetchPagedData = jest.fn().mockResolvedValue({ data: [], paging: null });
  await service.getCampaigns("1", ["name"], { effectiveStatus: ["ACTIVE", "WITH_ISSUES"] });
  await service.getCampaigns("1");
  const [filtered, all] = service.fetchPagedData.mock.calls;
  expect(filtered[0]).toMatch(/\/act_1\/campaigns$/);
  expect(filtered[1]).toMatchObject({ fields: "name", effective_status: '["ACTIVE","WITH_ISSUES"]' });
  expect(all[1]).not.toHaveProperty("effective_status");
});
