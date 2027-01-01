const mockGet = jest.fn();
const mockFindMany = jest.fn();
const mockPageToken = jest.fn();

jest.mock("axios", () => ({ get: mockGet }));
jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: () => ({ facebookPage: { findMany: mockFindMany } }),
}));
jest.mock("../../services/facebookSystemUserTokenService", () => ({
  resolvePageAccessTokenWithSystemUser: mockPageToken,
}));

const { readPageLink, readPageFromLink } = require("../../services/facebookPageLinkService");

const LINK = "https://web.facebook.com/profile.php?id=61500000000001";
const PAGE = { pageId: "1300000000000001", pageName: "Clinic", pageAccessToken: "page-token" };
const refuse = (code) => Promise.reject({ response: { data: { error: { code } } } });
const read = (url = LINK, companyToken = "user-token") =>
  readPageFromLink({ companyId: "c1", url, getCompanyToken: async () => companyToken });

/** Facebook's answers: `link` for the question about the link (by token), then the page and its posts. */
function facebook({ link, page = { id: PAGE.pageId, about: "About us" }, posts = { data: [] } }) {
  mockGet.mockImplementation((url, { params }) => {
    const answer = params.id ? link(params.access_token) : url.endsWith("/posts") ? posts : page;
    return answer instanceof Promise ? answer : Promise.resolve({ data: answer });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFindMany.mockResolvedValue([PAGE]);
  mockPageToken.mockResolvedValue("page-token");
});

describe("readPageLink", () => {
  test.each([
    [LINK, "61500000000001"],
    ["www.facebook.com/profile.php?id=61500000000001&mibextid=ZbWKwL", "61500000000001"],
    ["https://m.facebook.com/61500000000001/", "61500000000001"],
    ["https://www.facebook.com/people/Clinic/61500000000001/", "61500000000001"],
    ["https://www.facebook.com/p/Clinic-61500000000001/", "61500000000001"],
    ["https://www.facebook.com/عيادة-61500000000001/", "61500000000001"],
    ["https://business.facebook.com/latest/home?asset_id=1300000000000001", "1300000000000001"],
    ["https://www.facebook.com/permalink.php?story_fbid=5&id=61500000000001", "61500000000001"],
    ["https://www.facebook.com/Vodafone.Egypt/posts/123", "Vodafone.Egypt"],
    ["facebook.com/brand-2020", "brand-2020"],
  ])("%s names the page %s", (url, handle) => expect(readPageLink(url)).toEqual({ handle }));

  test.each([
    ["https://www.facebook.com/share/AbCdEf1234/", "SHARE_LINK"],
    ["https://fb.me/abc", "SHARE_LINK"],
    ["https://www.facebook.com/groups/123", "NOT_A_PAGE_LINK"],
    ["https://www.facebook.com/reel/1500000000000002/", "NOT_A_PAGE_LINK"],
    ["https://www.facebook.com/", "NOT_A_PAGE_LINK"],
    ["https://www.facebook.com/%E0%A4%A", "NOT_A_PAGE_LINK"],
    ["https://evilfacebook.com/page", "NOT_FACEBOOK"],
    ["https://facebook.com.evil.com/page", "NOT_FACEBOOK"],
    ["", "NOT_FACEBOOK"],
  ])("%s has no page name: %s", (url, reason) => expect(readPageLink(url)).toEqual({ reason }));
});

describe("readPageFromLink", () => {
  test("the other number of a connected page still reads that page", async () => {
    facebook({
      link: () => ({ id: PAGE.pageId, name: "Clinic" }),
      posts: { data: [{ message: "x".repeat(900), created_time: "2026-12-31", permalink_url: "p" }] },
    });
    const result = await read();
    expect(result).toMatchObject({ status: "CONNECTED", reason: null, page: { about: "About us" } });
    expect(result.posts[0].text).toHaveLength(600);
    expect(mockFindMany.mock.calls[0][0].where).toEqual({ companyId: "c1", status: "connected" });
  });

  test("the page's own token is asked when the company login may not see it", async () => {
    facebook({ link: (token) => (token === "page-token" ? { id: PAGE.pageId } : refuse(100)) });
    expect((await read()).status).toBe("CONNECTED");
  });

  test("a page of the login that is not connected gives its name only", async () => {
    facebook({ link: () => ({ id: "999", name: "Other" }) });
    const result = await read();
    expect(result).toMatchObject({ status: "ACCESSIBLE_BUT_NOT_CONNECTED", page: { id: "999", name: "Other" }, posts: null });
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["refused by every token", () => refuse(100), "NOT_VISIBLE"],
    ["every token dead", () => refuse(190), "CONNECTION_EXPIRED"],
    ["one token dead, the other refused", (token) => refuse(token === "user-token" ? 190 : 10), "NOT_VISIBLE"],
    ["a limit on one token", (token) => refuse(token === "user-token" ? 4 : 100), "FACEBOOK_ERROR"],
    ["no answer", () => Promise.reject(new Error("timeout")), "FACEBOOK_ERROR"],
    ["an answer that is only the link", () => ({ id: "https://www.facebook.com/x" }), "NOT_VISIBLE"],
  ])("%s: unknown, never another page", async (_, link, reason) => {
    facebook({ link });
    expect(await read()).toMatchObject({ status: "UNKNOWN", reason, message: expect.any(String), page: null });
  });

  test("nothing connected at all", async () => {
    mockFindMany.mockResolvedValue([]);
    expect((await read(LINK, null)).reason).toBe("NO_CONNECTION");
    expect(mockGet).not.toHaveBeenCalled();
  });

  test("posts refused: the page is still read, and it says something is missing", async () => {
    facebook({ link: () => ({ id: PAGE.pageId }), posts: refuse(10) });
    expect(await read()).toMatchObject({ status: "CONNECTED", reason: "PARTLY_READ", page: { about: "About us" }, posts: null });
  });
});
