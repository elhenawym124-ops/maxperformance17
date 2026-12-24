// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { tokenManager } from "../tokenManager";

const tokenOf = (companyId: string) => `x.${btoa(JSON.stringify({ companyId }))}.y`;
/** What this tab sees when another tab writes: the shared value has changed, then the event arrives. */
const otherTabWrites = (key: string, value: string | null) => {
  const oldValue = localStorage.getItem(key);
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue: value }));
};

describe("two tabs in two companies", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("accessToken", tokenOf("a"));
    localStorage.setItem("refreshToken", "opaque");
  });

  it("stays in its company when another tab moves to another one", () => {
    otherTabWrites("accessToken", tokenOf("b"));
    expect(tokenManager.getAccessToken()).toBe(tokenOf("a"));
    otherTabWrites("accessToken", tokenOf("c"));
    expect(tokenManager.getAccessToken()).toBe(tokenOf("a"));
  });

  it("still signs out with the other tab, and follows a renewal in the same company", () => {
    const renewed = `z${tokenOf("a")}`;
    otherTabWrites("accessToken", renewed);
    expect(tokenManager.getAccessToken()).toBe(renewed);
    otherTabWrites("accessToken", null);
    expect(tokenManager.getAccessToken()).toBeNull();
  });
});
