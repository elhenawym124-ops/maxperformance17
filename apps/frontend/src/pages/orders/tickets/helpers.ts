import { inRecordCompany } from "../../../services/companyApi";
import type { OrderTicket } from "./types";

export type TFn = (key: string, options?: Record<string, unknown>) => string;

/** Runs one change; true when it worked (the error is already shown). */
export type RunJob = (job: () => Promise<unknown>) => Promise<boolean>;

export const TICKETS_KEY = "order-tickets";

/** The name the server gives to what the system wrote itself. */
export const SYSTEM_ACTOR = "\u0627\u0644\u0646\u0638\u0627\u0645";

export const dateLocale = (lang?: string): string => (lang && lang !== "ar" ? "en-GB" : "ar-EG-u-nu-latn");

export const formatDateTime = (iso: string, lang?: string): string =>
  new Date(iso).toLocaleString(dateLocale(lang), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** "5 min", "3 h", "2 days": the nearest whole unit of a span. */
export const formatDuration = (ms: number, t: TFn): string => {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (minutes < 60) return t("orderTickets.minutes", { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("orderTickets.hours", { n: hours });
  return t("orderTickets.days", { n: Math.round(hours / 24) });
};

export interface TicketTiming {
  late: boolean;
  text: string;
}

/** What to show under a ticket: who it waits for, or the time left / late. Nothing once solved. */
export const ticketTiming = (
  ticket: Pick<OrderTicket, "status" | "waitingFor" | "dueAt">,
  t: TFn,
  now = Date.now(),
): TicketTiming => {
  if (ticket.status === "SOLVED") return { late: false, text: "" };
  if (ticket.status === "WAITING" && ticket.waitingFor) {
    return {
      late: false,
      text: t("orderTickets.waitingOn", { name: t(`orderTickets.waitingFor.${ticket.waitingFor}`) }),
    };
  }
  const diff = new Date(ticket.dueAt).getTime() - now;
  const time = formatDuration(diff, t);
  return diff < 0 ? { late: true, text: t("orderTickets.lateBy", { time }) } : { late: false, text: t("orderTickets.dueIn", { time }) };
};

const pad = (n: number) => String(n).padStart(2, "0");

/** ISO time -> value of a datetime-local input (local time). */
export const toLocalInput = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Value of a datetime-local input -> ISO time, or "" when empty or wrong. */
export const fromLocalInput = (value: string): string => {
  const d = new Date(value);
  return value && !Number.isNaN(d.getTime()) ? d.toISOString() : "";
};

export const formatTotal = (total: string | number, currency: string | null): string =>
  `${Number(total).toLocaleString("en-GB")}${currency ? ` ${currency}` : ""}`;

/** The address of a ticket, in the company of the record it was reached from. */
export const ticketPath = (id: string, companyId?: string | null): string =>
  inRecordCompany(`/orders/tickets?view=open&id=${encodeURIComponent(id)}`, companyId);
