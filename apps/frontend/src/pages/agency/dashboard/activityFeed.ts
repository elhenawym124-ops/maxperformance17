import { AgencyApproval, AgencyClient, ClientInvoiceStatement } from "./types";
import { AgencyProposal } from "../proposals/types";
import { AgencyTabId } from "./tabs";
import { Tone } from "./ui/AgencySurface";

export type ActivityKind = "client" | "invoice" | "approval" | "proposal" | "sync";

export interface ActivityEvent {
  id: string;
  at: string;
  kind: ActivityKind;
  title: string;
  detail?: string;
  amount?: number;
  tab: AgencyTabId;
}

export const ACTIVITY_KIND_META: Record<
  ActivityKind,
  { label: string; tone: Tone }
> = {
  client: { label: "عملاء", tone: "primary" },
  invoice: { label: "تحصيل", tone: "success" },
  approval: { label: "موافقات", tone: "warning" },
  proposal: { label: "عروض", tone: "primary" },
  sync: { label: "مزامنة", tone: "neutral" },
};

const validDate = (value?: string | null): string | null => {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};

const statusOf = (status: AgencyApproval["status"]) => String(status).toLowerCase();

/**
 * One chronological feed across every agency surface, derived from data the
 * dashboard already holds — no extra endpoint, no audit table to keep in sync.
 */
export function buildActivityFeed(input: {
  clients: AgencyClient[];
  approvals: AgencyApproval[];
  proposals: AgencyProposal[];
  statements?: ClientInvoiceStatement[];
}): ActivityEvent[] {
  const { clients, approvals, proposals, statements = [] } = input;
  const events: ActivityEvent[] = [];

  clients.forEach((client) => {
    const created = validDate(client.createdAt);
    if (created) {
      events.push({
        id: `client-created-${client.id}`,
        at: created,
        kind: "client",
        title: `أُضيف عميل — ${client.name}`,
        detail: client.contactPerson || client.email || undefined,
        tab: "clients",
      });
    }
    const synced = validDate(client.lastSyncedAt);
    if (synced) {
      events.push({
        id: `client-sync-${client.id}`,
        at: synced,
        kind: "sync",
        title: `مزامنة بيانات — ${client.name}`,
        detail: client.lastSyncSource || undefined,
        tab: "clients",
      });
    }
    (client.extraServices || []).forEach((extra) => {
      const at = validDate(extra.date);
      if (!at) return;
      events.push({
        id: `extra-${client.id}-${extra.id}`,
        at,
        kind: "invoice",
        title: `بند إضافي — ${extra.title}`,
        detail: client.name,
        amount: Number(extra.amount) || 0,
        tab: "invoices",
      });
    });
  });

  approvals.forEach((approval) => {
    const created = validDate(approval.createdAt);
    const status = statusOf(approval.status);
    if (created) {
      events.push({
        id: `approval-created-${approval.id}`,
        at: created,
        kind: "approval",
        title: `طلب موافقة — ${approval.title}`,
        detail: approval.clientName,
        tab: "approvals",
      });
    }
    const updated = validDate((approval as AgencyApproval & { updatedAt?: string }).updatedAt);
    if (updated && status !== "client_review") {
      events.push({
        id: `approval-status-${approval.id}`,
        at: updated,
        kind: "approval",
        title:
          status === "approved"
            ? `اعتماد محتوى — ${approval.title}`
            : `طلب تعديلات — ${approval.title}`,
        detail: approval.clientFeedback || approval.clientName,
        tab: "approvals",
      });
    }
  });

  proposals.forEach((proposal) => {
    const created = validDate(proposal.createdAt);
    if (created) {
      events.push({
        id: `proposal-created-${proposal.id}`,
        at: created,
        kind: "proposal",
        title: `خطة نمو — ${proposal.clientName}`,
        detail: proposal.title,
        tab: "proposals",
      });
    }
    const viewed = validDate(proposal.lastViewedAt);
    if (viewed) {
      events.push({
        id: `proposal-viewed-${proposal.id}`,
        at: viewed,
        kind: "proposal",
        title: `العميل فتح الخطة — ${proposal.clientName}`,
        detail: `${proposal.viewsCount || 1} مشاهدة`,
        tab: "proposals",
      });
    }
    const accepted = validDate(proposal.acceptedAt);
    if (accepted) {
      events.push({
        id: `proposal-accepted-${proposal.id}`,
        at: accepted,
        kind: "proposal",
        title: `اعتماد خطة — ${proposal.clientName}`,
        detail: proposal.acceptanceNotes || undefined,
        tab: "proposals",
      });
    }
  });

  statements.forEach((statement) => {
    const paidAt = validDate(statement.paidAt);
    if (paidAt && Number(statement.paidAmount) > 0) {
      events.push({
        id: `invoice-paid-${statement.clientId}-${statement.month}`,
        at: paidAt,
        kind: "invoice",
        title: `تحصيل فاتورة — ${statement.clientName}`,
        detail: statement.month,
        amount: Number(statement.paidAmount) || 0,
        tab: "invoices",
      });
    }
  });

  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
