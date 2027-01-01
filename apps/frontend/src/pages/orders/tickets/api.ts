import type { CompanyApi } from "../../../services/companyApi";
import type {
  NewTicket,
  OrderTicket,
  TicketDetail,
  TicketKind,
  TicketList,
  TicketPerson,
  TicketView,
  WaitingFor,
} from "./types";

const BASE = "/orders-new/tickets";

type Answer<T> = { success: boolean; data: T };

/** `api` comes from useCompanyApi(), so a ticket always goes to the company of the record that is open. */
export const fetchTickets = async (
  api: CompanyApi,
  params: { view: TicketView; kind?: TicketKind | ""; q?: string; page?: number },
): Promise<TicketList> => (await api.get<Answer<TicketList>>(BASE, { params })).data.data;

export const fetchOrderTickets = async (api: CompanyApi, orderRef: string): Promise<OrderTicket[]> =>
  (await api.get<Answer<OrderTicket[]>>(`${BASE}/order/${encodeURIComponent(orderRef)}`)).data.data;

export const fetchTicket = async (api: CompanyApi, id: string): Promise<TicketDetail> =>
  (await api.get<Answer<TicketDetail>>(`${BASE}/${encodeURIComponent(id)}`)).data.data;

export const fetchTicketStaff = async (api: CompanyApi): Promise<TicketPerson[]> =>
  (await api.get<Answer<TicketPerson[]>>(`${BASE}/staff`)).data.data;

/** `existed`: the same problem was already open on this order, and the note was added to it. */
export const createTicket = async (
  api: CompanyApi,
  input: NewTicket,
): Promise<{ ticket: OrderTicket; existed: boolean }> =>
  (await api.post<Answer<{ ticket: OrderTicket; existed: boolean }>>(BASE, input)).data.data;

export const addTicketNote = (api: CompanyApi, id: string, text: string) =>
  api.post(`${BASE}/${id}/note`, { text });

export const startTicket = (api: CompanyApi, id: string) =>
  api.post(`${BASE}/${id}/status`, { status: "WORKING" });

export const waitTicket = (api: CompanyApi, id: string, waitingFor: WaitingFor) =>
  api.post(`${BASE}/${id}/status`, { status: "WAITING", waitingFor });

export const assignTicket = (api: CompanyApi, id: string, userId: string) =>
  api.post(`${BASE}/${id}/assign`, { userId });

export const setTicketDue = (api: CompanyApi, id: string, dueAt: string) =>
  api.post(`${BASE}/${id}/due`, { dueAt });

export const solveTicket = (api: CompanyApi, id: string, resolution: string) =>
  api.post(`${BASE}/${id}/solve`, { resolution });

export const reopenTicket = (api: CompanyApi, id: string) => api.post(`${BASE}/${id}/reopen`);

export const ticketErrorMessage = (error: unknown, fallback: string): string => {
  const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === "string" && message ? message : fallback;
};
