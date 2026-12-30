import { isAxiosError } from "axios";

/** The session could not be renewed because the call got no answer (see `sessionRefresh`). */
const isLostRenewal = (error: unknown) => (error as { reason?: string } | null)?.reason === "transient_failure";

/** No answer at all, as opposed to an answer that says no. */
export const isConnectionFailure = (error: unknown) =>
  isAxiosError(error) ? !error.response : isLostRenewal(error);

/** What the server said when it refused, such as a missing permission. */
export const refusalMessage = (error: unknown): string | undefined =>
  isAxiosError(error) && error.response && error.response.status < 500 ? error.response.data?.message : undefined;

/** Quick failures (a server restart) are worth three more tries; a wait that ran out only one. */
export const shouldRetryDashboard = (failures: number, error: unknown) => {
  const ranOut = isLostRenewal(error) || (isAxiosError(error) && error.code === "ECONNABORTED");
  return failures < (ranOut ? 1 : 3);
};
