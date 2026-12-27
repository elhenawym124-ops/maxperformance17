let account;

jest.mock("../../services/sharedDatabase", () => {
  const actual = jest.requireActual("../../services/sharedDatabase");
  // Every table is empty except the account the report is about
  const empty = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
  };
  return {
    ...actual,
    getSharedPrismaClient: () =>
      new Proxy({}, {
        get: (_, table) =>
          table === "user" ? { ...empty, findFirst: async () => account } : empty,
      }),
  };
});

const { getEmployeeReport } = require("../../controller/hrController");

async function numberShown(accountNumber, hrFile) {
  account = {
    id: "u1",
    companyId: "company-1",
    firstName: "shady",
    lastName: "bahaa",
    employeeNumber: accountNumber,
    employees: hrFile,
  };
  const res = { status: () => res, json: (body) => (res.body = body) };
  await getEmployeeReport(
    { user: { companyId: "company-1" }, query: { employeeId: "u1", month: "12", year: "2026" } },
    res,
  );
  return (res.body.report || res.body.data || res.body).employee?.employeeNumber;
}

describe("comprehensive employee report number", () => {
  test("is the one in this company's HR file, as on the employees page", async () => {
    const inFile = (companyId) => ({ id: "e1", companyId, employeeNumber: "EMP00011" });
    expect(await numberShown("EMP00010", inFile("company-1"))).toBe("EMP00011");
    expect(await numberShown("EMP00010", inFile("company-2"))).toBe("EMP00010");
    expect(await numberShown("EMP00010", null)).toBe("EMP00010");
  });
});
