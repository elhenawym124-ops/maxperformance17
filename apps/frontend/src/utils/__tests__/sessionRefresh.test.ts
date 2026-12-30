jest.mock("../../config/environment", () => ({
  getApiUrl: () => "http://localhost:3007/api/v1",
  isCapacitorNative: () => false,
}));

jest.mock("../tokenManager", () => ({
  tokenManager: {
    getAccessToken: jest.fn(),
    getRefreshToken: jest.fn(),
    setAccessToken: jest.fn(),
    setRefreshToken: jest.fn(),
  },
}));

import {
  refreshSessionTokens,
  shouldClearSessionOnRefreshFailure,
} from "../sessionRefresh";
import { tokenManager } from "../tokenManager";

const mockedTokenManager = tokenManager as jest.Mocked<typeof tokenManager>;

describe("sessionRefresh helpers", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockedTokenManager.getRefreshToken.mockReturnValue("refresh-token");
  });

  it("persists renewed tokens when refresh succeeds", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        accessToken: "new-access-token",
        refreshToken: "new-refresh-token",
      }),
    });

    const result = await refreshSessionTokens(fetchMock as unknown as typeof fetch);

    expect(result).toEqual({
      ok: true,
      accessToken: "new-access-token",
      refreshToken: "new-refresh-token",
    });
    expect(mockedTokenManager.setAccessToken).toHaveBeenCalledWith("new-access-token");
    expect(mockedTokenManager.setRefreshToken).toHaveBeenCalledWith("new-refresh-token");
  });

  it("says which company this tab works in, since the cookie is shared by all tabs", async () => {
    mockedTokenManager.getAccessToken.mockReturnValue(`x.${btoa(JSON.stringify({ companyId: "company-a" }))}.y`);
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 503, json: jest.fn() });

    await refreshSessionTokens(fetchMock as unknown as typeof fetch);

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ refreshToken: "refresh-token", companyId: "company-a" });
  });

  it("treats 401 refresh rejection as an auth failure that should clear the session", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: jest.fn().mockResolvedValue({
        message: "Invalid refresh token",
      }),
    });

    const result = await refreshSessionTokens(fetchMock as unknown as typeof fetch);

    expect(result).toEqual({
      ok: false,
      reason: "auth_failure",
      status: 401,
      message: "Invalid refresh token",
    });
    expect(shouldClearSessionOnRefreshFailure(result)).toBe(true);
  });

  it("ends a renewal that never gets an answer, and keeps the session", async () => {
    const original = AbortSignal.timeout;
    AbortSignal.timeout = () => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 1);
      return controller.signal;
    };
    const neverAnswers = (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("timed out"))));

    const result = await refreshSessionTokens(neverAnswers as unknown as typeof fetch);
    AbortSignal.timeout = original;

    expect(result).toEqual({ ok: false, reason: "transient_failure", message: "timed out" });
    expect(shouldClearSessionOnRefreshFailure(result)).toBe(false);
  });

  it("treats 503 refresh rejection as transient and preserves the session", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: jest.fn().mockResolvedValue({
        message: "Authentication service temporarily unavailable",
      }),
    });

    const result = await refreshSessionTokens(fetchMock as unknown as typeof fetch);

    expect(result).toEqual({
      ok: false,
      reason: "transient_failure",
      status: 503,
      message: "Authentication service temporarily unavailable",
    });
    expect(shouldClearSessionOnRefreshFailure(result)).toBe(false);
  });
});
