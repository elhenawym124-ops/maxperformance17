/** @vitest-environment jsdom */
import { expect, test } from "vitest";
import { apiClient } from "../apiClient";

/** What really leaves, after the interceptors. */
const sent = async (call: (adapter: any) => Promise<unknown>) => {
  let request: any;
  await call(async (config: any) => {
    request = config;
    return { data: {}, status: 200, statusText: "OK", headers: {}, config };
  });
  return request;
};

test("a request of another company names it in the header only", async () => {
  const got = await sent((adapter) => apiClient.get("/conversations?companyId=b&tab=all", { _companyId: "b", params: { companyId: "b", page: 2 }, adapter } as any));
  expect(got.headers["X-Company-Id"]).toBe("b");
  expect(got.url).toBe("conversations?tab=all");
  expect(got.params).toEqual({ page: 2 });

  const posted = await sent((adapter) => apiClient.post("/orders", { companyId: "b", total: 5 }, { _companyId: "b", adapter } as any));
  expect(JSON.parse(posted.data)).toEqual({ total: 5 });
});

test("a different company named in the body is left for the server to refuse, and files are not touched", async () => {
  const posted = await sent((adapter) => apiClient.post("/orders", { companyId: "c" }, { _companyId: "b", adapter } as any));
  expect(JSON.parse(posted.data)).toEqual({ companyId: "c" });
  const form = new FormData();
  form.append("companyId", "b");
  const uploaded = await sent((adapter) => apiClient.post("/upload", form, { _companyId: "b", adapter } as any));
  expect(uploaded.data).toBe(form);
});

test("an ordinary request keeps what it names", async () => {
  const got = await sent((adapter) => apiClient.get("/conversations", { params: { companyId: "a" }, adapter } as any));
  expect(got.params).toEqual({ companyId: "a" });
});
