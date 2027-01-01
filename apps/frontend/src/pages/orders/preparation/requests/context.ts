import { createContext, useContext } from "react";
import { EMPTY_REQUESTS, type PrepRequest, type PrepRequestsData, type RejectInput } from "./types";

export interface PreparationRequestsState extends PrepRequestsData {
  pending: PrepRequest[];
  pendingByOrder: Map<string, PrepRequest>;
  focusId: string | null;
  setFocusId: (id: string | null) => void;
  busy: boolean;
  approve: (request: PrepRequest) => Promise<boolean>;
  reject: (input: RejectInput) => Promise<boolean>;
  withdraw: (id: string) => Promise<boolean>;
  waybillDone: (id: string) => Promise<boolean>;
}

const noop = async () => false;

export const DISABLED_STATE: PreparationRequestsState = {
  ...EMPTY_REQUESTS,
  pending: [],
  pendingByOrder: new Map(),
  focusId: null,
  setFocusId: () => undefined,
  busy: false,
  approve: noop,
  reject: noop,
  withdraw: noop,
  waybillDone: noop,
};

export const PreparationRequestsContext = createContext<PreparationRequestsState>(DISABLED_STATE);

export const usePreparationRequestsContext = () => useContext(PreparationRequestsContext);

export const usePendingRequestFor = (orderNumber: string): PrepRequest | undefined =>
  useContext(PreparationRequestsContext).pendingByOrder.get(orderNumber);
