import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GovernorateAreaSearch } from "../GovernorateAreaSearch";
import { AreaCarrierProvider, searchMegaAreas, useSetAreaCarrier } from "../areaCarrier";

const SWAN = "cmleybpf70028juo2wwpmp8rt";
let mockCompanyId = SWAN;
const mockGet = jest.fn();

jest.mock("../../../hooks/useAuthSimple", () => ({
  useOptionalAuth: () => ({ user: { companyId: mockCompanyId } }),
}));
jest.mock("../../../services/apiClient", () => ({
  apiClient: { get: (...args: unknown[]) => mockGet(...args) },
}));

const megaSectors = [
  { id: 1, name: "مدينة نصر", gov_id: 1, gov_name: "القاهرة" },
  { id: 2, name: "عزبة النخلعزبة النخل", gov_id: 1, gov_name: "القاهرة" },
  { id: 3, name: "جسر السويس", gov_id: 1, gov_name: "القاهرة" },
  { id: 4, name: "حي الاربعين", gov_id: 2, gov_name: "السويس" },
  { id: 5, name: "حي عتاقة", gov_id: 2, gov_name: "السويس" },
  { id: 6, name: "الدرب الأحمر", gov_id: 1, gov_name: "القاهرة" },
  { id: 7, name: "الدرب الاحمر", gov_id: 1, gov_name: "القاهرة" },
  { id: 8, name: "البرلـــس", gov_id: 3, gov_name: "كفر الشيخ" },
];

let defaultCarrier = "MEGA";
beforeEach(() => {
  mockCompanyId = SWAN;
  defaultCarrier = "MEGA";
  mockGet.mockReset().mockImplementation(async (url: string, config?: any) => {
    if (url === "/shipping-companies/active-carriers") {
      return { data: { success: true, data: [{ providerKey: defaultCarrier }] } };
    }
    if (url === "/mega/sectors") return { data: { success: true, data: megaSectors } };
    if (url === "/turbo/search-area") {
      return {
        data: {
          data: {
            matches: [
              { governorateId: "1", governorate: "القاهرة", areaId: "9", area: `تربو ${config.params.q}`, confidence: 1 },
            ],
          },
        },
      };
    }
    throw new Error(`unexpected ${url}`);
  });
});

const CarrierButtons = () => {
  const setCarrier = useSetAreaCarrier();
  return (
    <>
      <button onClick={() => setCarrier("MEGA")}>pick-mega</button>
      <button onClick={() => setCarrier("TURBO")}>pick-turbo</button>
    </>
  );
};

const openAndSearch = async (text: string) => {
  fireEvent.click(screen.getByRole("button", { name: /ابحث عن المنطقة/ }));
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: text } });
};
const calls = (url: string) => mockGet.mock.calls.filter(([called]) => called === url).length;

describe("order area picker", () => {
  // First on purpose: a loaded Mega list stays cached for the tests below.
  it("Swan: says so when Mega's list cannot be loaded, and never shows Turbo's instead", async () => {
    const answer = mockGet.getMockImplementation()!;
    mockGet.mockImplementation(async (url: string, config?: any) => {
      if (url === "/mega/sectors") throw new Error("down");
      return answer(url, config);
    });
    render(<GovernorateAreaSearch onChange={jest.fn()} />);
    await waitFor(() => expect(calls("/shipping-companies/active-carriers")).toBe(1));
    await openAndSearch("مدينة نصر");
    expect(await screen.findByText("تعذر تحميل مناطق ميجا")).toBeTruthy();
    expect(calls("/turbo/search-area")).toBe(0);
  });

  it("Swan: follows the carrier selected on the order page", async () => {
    const onChange = jest.fn();
    render(
      <AreaCarrierProvider>
        <CarrierButtons />
        <GovernorateAreaSearch onChange={onChange} />
      </AreaCarrierProvider>,
    );
    act(() => screen.getByText("pick-turbo").click());
    await openAndSearch("عزبة");
    expect(await screen.findByText("تربو عزبة")).toBeTruthy();
    expect(screen.getByPlaceholderText("ابحث في مناطق تربو...")).toBeTruthy();

    act(() => screen.getByText("pick-mega").click());
    expect(await screen.findByText("عزبة النخل")).toBeTruthy();
    expect(screen.queryByText("تربو عزبة")).toBeNull();
    expect(screen.getByPlaceholderText("ابحث في مناطق ميجا...")).toBeTruthy();

    fireEvent.click(screen.getByText("عزبة النخل"));
    expect(onChange).toHaveBeenCalledWith({ governorate: "القاهرة", area: "عزبة النخل" });
  });

  it("Swan: uses the company's default carrier where no carrier is selected", async () => {
    render(<GovernorateAreaSearch onChange={jest.fn()} autoSearchText="شارع 9 مدينة نصر القاهرة" />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("مدينة نصر")).toBeTruthy();
    expect(calls("/turbo/search-area")).toBe(0);
  });

  it("Swan: keeps Turbo when Turbo is the default", async () => {
    defaultCarrier = "TURBO";
    render(<GovernorateAreaSearch onChange={jest.fn()} />);
    await waitFor(() => expect(calls("/shipping-companies/active-carriers")).toBe(1));
    await openAndSearch("مدينة نصر");
    expect(await screen.findByText("تربو مدينة نصر")).toBeTruthy();
  });

  it("other companies: always Turbo, with no extra requests or text", async () => {
    mockCompanyId = "another-company";
    render(
      <AreaCarrierProvider>
        <CarrierButtons />
        <GovernorateAreaSearch onChange={jest.fn()} searchPlaceholder="النص الأصلي" />
      </AreaCarrierProvider>,
    );
    act(() => screen.getByText("pick-mega").click());
    await openAndSearch("مدينة نصر");
    expect(await screen.findByText("تربو مدينة نصر")).toBeTruthy();
    expect(screen.getByPlaceholderText("النص الأصلي")).toBeTruthy();
    expect(mockGet.mock.calls.map(([url]) => url)).toEqual(["/turbo/search-area"]);
  });
});

describe("searchMegaAreas", () => {
  const rows = megaSectors.map((s) => ({
    governorateId: String(s.gov_id),
    governorate: s.gov_name,
    areaId: String(s.id),
    area: s.name,
    confidence: 1,
  }));
  const names = (text: string) => searchMegaAreas(rows, text).map((row) => row.area);

  it("lists a whole governorate, and does not confuse a road with it", () => {
    expect(names("السويس")).toEqual(expect.arrayContaining(["حي الاربعين", "حي عتاقة"]));
    expect(names("جسر السويس")).toEqual(["جسر السويس"]);
  });

  it("ignores spelling variants and finds the area inside an address", () => {
    expect(names("مدينه نصر")).toEqual(["مدينة نصر"]);
    expect(names("البرلس")).toEqual(["البرلـــس"]);
    expect(names("عمارة 5 شارع الطيران مدينة نصر")).toEqual(["مدينة نصر"]);
    expect(names("مكان غير موجود")).toEqual([]);
  });
});
