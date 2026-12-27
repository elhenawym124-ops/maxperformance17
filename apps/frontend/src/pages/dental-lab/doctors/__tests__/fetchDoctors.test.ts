// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({ apiClient: { get } }));

import { fetchDoctors, fetchDoctorsFull } from "../../shared";

// Same paging rules as the server: 50 by default, 200 at most.
const serveDoctors = (count: number) => {
  const all = Array.from({ length: count }, (_, i) => ({ id: `doc-${i + 1}` }));
  get.mockImplementation(async (_url: string, { params = {} }: { params?: { page?: number; limit?: number } } = {}) => {
    const limit = Math.min(200, params.limit || 50);
    const skip = ((params.page || 1) - 1) * limit;
    return {
      data: {
        success: true,
        data: { items: all.slice(skip, skip + limit), total: count, activeCount: count, archivedCount: 6 },
      },
    };
  });
};

describe("dental doctors list", () => {
  beforeEach(() => get.mockReset());

  it("returns every doctor when there are more than 50", async () => {
    serveDoctors(75);
    const res = await fetchDoctorsFull({ archived: false });
    expect(res.items).toHaveLength(75);
    expect(res.activeCount).toBe(75);
    expect(res.archivedCount).toBe(6);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("keeps loading past one server page without repeating anyone", async () => {
    serveDoctors(450);
    const items = await fetchDoctors({ all: true });
    expect(new Set(items.map((d) => d.id)).size).toBe(450);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("passes the search text and reports a server failure", async () => {
    serveDoctors(1);
    await fetchDoctors("بهاء");
    expect(get.mock.calls[0]?.[1].params).toMatchObject({ search: "بهاء" });

    get.mockResolvedValue({ data: { success: false, error: "غير مصرح" } });
    await expect(fetchDoctors()).rejects.toThrow("غير مصرح");
  });
});
