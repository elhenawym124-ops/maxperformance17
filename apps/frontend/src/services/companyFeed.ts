import { io, type Socket } from "socket.io-client";
import { getDeviceFingerprint } from "../utils/deviceFingerprint";
import { tokenManager } from "../utils/tokenManager";
import { buildWsUrl } from "../utils/urlHelper";

export interface LiveSource {
  on(event: string, handler: (...args: any[]) => void): unknown;
  off(event: string, handler: (...args: any[]) => void): unknown;
}

/**
 * Live events of the open company and the others given, for one screen that shows them together.
 * On its own connection: the shared one feeds the whole app, which would take another company's
 * orders and messages for the open one's. The server lets a member into a company's room only.
 */
export function openCompanyFeed(companyIds: string[]): LiveSource & { close: () => void } {
  const socket: Socket = io(buildWsUrl(), {
    transports: ["websocket", "polling"],
    forceNew: true,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
    // Read on every attempt: the session may have been renewed since the last one.
    auth: (send) => send({ token: tokenManager.getAccessToken(), deviceFingerprint: getDeviceFingerprint() }),
  });
  socket.on("connect", () => companyIds.forEach((companyId) => socket.emit("join_company_room", { companyId })));
  // A refused session is not retried by the client itself.
  const wake = () => {
    if (!socket.connected && tokenManager.getAccessToken()) socket.connect();
  };
  window.addEventListener("focus", wake);

  return {
    on: (event, handler) => socket.on(event, handler),
    off: (event, handler) => socket.off(event, handler),
    close: () => {
      window.removeEventListener("focus", wake);
      socket.disconnect();
    },
  };
}
