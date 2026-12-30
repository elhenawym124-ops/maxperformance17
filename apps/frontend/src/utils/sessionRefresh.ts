import { getApiUrl, isCapacitorNative } from "../config/environment";
import { extractCompanyIdFromToken } from "./portalSessionManager";
import { tokenManager } from "./tokenManager";

export type SessionRefreshResult =
  | {
      ok: true;
      accessToken: string;
      refreshToken: string;
    }
  | {
      ok: false;
      reason: "missing_refresh_token" | "auth_failure" | "transient_failure";
      status?: number;
      message?: string;
    };

type FetchImpl = typeof fetch;

const SESSION_REQUEST_TIMEOUT_MS = 15_000;

/** The whole app waits for these calls, so a request that gets lost must end by itself. */
export const sessionTimeLimit = (): AbortSignal | null =>
  typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(SESSION_REQUEST_TIMEOUT_MS) : null;

const parseResponseJson = async (
  response: Response,
): Promise<Record<string, unknown> | null> => {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
};

export const shouldClearSessionOnRefreshFailure = (
  result: SessionRefreshResult,
): boolean =>
  !result.ok &&
  (result.reason === "missing_refresh_token" || result.reason === "auth_failure");

export const refreshSessionTokens = async (
  fetchImpl: FetchImpl = fetch,
): Promise<SessionRefreshResult> => {
  // ponytail: refresh token is now httpOnly cookie, sent automatically with credentials:'include'
  // No need to read from tokenManager

  try {
    const fallbackRefreshToken = tokenManager.getRefreshToken();
    // The cookie is shared by every tab: without this, a tab would wake up in the company another one switched to.
    const companyId = extractCompanyIdFromToken(tokenManager.getAccessToken());
    const response = await fetchImpl(`${getApiUrl()}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(isCapacitorNative() ? { "X-Platform": "capacitor" } : {}),
      },
      body:
        fallbackRefreshToken || companyId
          ? JSON.stringify({
              ...(fallbackRefreshToken ? { refreshToken: fallbackRefreshToken } : {}),
              ...(companyId ? { companyId } : {}),
            })
          : undefined,
      credentials: "include",
      signal: sessionTimeLimit(),
    });

    const payload = await parseResponseJson(response);

    if (response.ok && payload?.accessToken) {
      tokenManager.setAccessToken(payload.accessToken as string);
      if (payload.refreshToken) {
        tokenManager.setRefreshToken(payload.refreshToken as string);
      }

      return {
        ok: true,
        accessToken: payload.accessToken as string,
        refreshToken: (payload.refreshToken as string) || "",
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        reason: "auth_failure",
        status: response.status,
        message: payload?.message || "Refresh rejected",
      };
    }

    return {
      ok: false,
      reason: "transient_failure",
      status: response.status,
      message: payload?.message || "Refresh temporarily unavailable",
    };
  } catch (error: unknown) {
    return {
      ok: false,
      reason: "transient_failure",
      message: error instanceof Error ? error.message : "Refresh request failed",
    };
  }
};
