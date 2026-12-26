const { readDisplayedAmount, readMoneyLeft } = require("../../utils/facebookAdMoneyLeft");

const prepaid = (display_string, rest = {}) => ({
  balance: "0",
  spend_cap: "0",
  amount_spent: "500000",
  funding_source_details: { id: "1", type: 20, display_string },
  ...rest,
});

describe("readDisplayedAmount", () => {
  it.each([
    ["Available Balance ($1,234.56 USD)", 1234.56],
    ["Available balance (EGP 80 EGP)", 80],
    ["الرصيد المتوفر (ج.م.‏ ٢٬٢٦٦٫٧٥ EGP)", 2266.75],
    ["الرصيد المتوفر (ج.م. 2,266.75 EGP)", 2266.75],
    ["Verfügbares Guthaben (1.234,56 € EUR)", 1234.56],
    ["Solde disponible (1\u202f234,56 € EUR)", 1234.56],
    ["Available Balance ($1,234 USD)", 1234],
    ["Available Balance ($1,234,567.8 USD)", 1234567.8],
    ["Available Balance ($0.00 USD)", 0],
    ["Available Balance (-$5.25 USD)", -5.25],
    ["Prepaid - $50.00", 50],
  ])("reads %s", (text, amount) => {
    expect(readDisplayedAmount(text)).toBe(amount);
  });

  it.each([
    [undefined],
    [""],
    ["Available Balance"],
    ["Available Balance ($10.00) + ad credit ($5.00)"],
    ["Balance $10.00 of $50.00"],
    ["Saldo (1.234 €)"],
    ["Balance (1,23,45)"],
  ])("does not guess at %s", (text) => {
    expect(readDisplayedAmount(text)).toBeNull();
  });
});

describe("readMoneyLeft", () => {
  it("reads a prepaid account from its text, never from the bill due", () => {
    expect(readMoneyLeft(prepaid("Available Balance ($75.00 USD)", { balance: "99900" }))).toEqual({
      isPrepaid: true,
      prepaidLeft: 75,
      capLeft: null,
    });
  });

  it("says a prepaid account could not be read", () => {
    expect(readMoneyLeft(prepaid("Prepaid"))).toEqual({
      isPrepaid: true,
      prepaidLeft: null,
      capLeft: null,
    });
  });

  it("subtracts what was spent from a spending limit", () => {
    expect(
      readMoneyLeft({
        balance: "1200",
        spend_cap: "100000",
        amount_spent: "92000",
        funding_source_details: { type: 1, display_string: "VISA *4242" },
      }),
    ).toEqual({ isPrepaid: false, prepaidLeft: null, capLeft: 80 });
  });

  it("finds nothing left to measure on a card account without a limit", () => {
    expect(
      readMoneyLeft({
        balance: "0",
        spend_cap: "0",
        amount_spent: "92000",
        funding_source_details: { type: 1, display_string: "VISA *4242" },
      }),
    ).toEqual({ isPrepaid: false, prepaidLeft: null, capLeft: null });
  });

  it("does not know how the account pays when Meta hides it", () => {
    expect(readMoneyLeft({ balance: "5000" })).toEqual({
      isPrepaid: null,
      prepaidLeft: null,
      capLeft: null,
    });
    expect(readMoneyLeft({ spend_cap: "100000" }).capLeft).toBeNull();
  });
});
