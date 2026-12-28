import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import useSocket from "../../../../hooks/useSocket";
import {
  assignLeadOwnerApi,
  cancelLeadApi,
  confirmLeadApi,
  logLeadCall,
} from "./api";
import { errorMessage, leadKey, normalizeWhatsAppPhone } from "./format";
import type { AssignTarget, LeadActionHandlers, OutcomePayload, QueueItem } from "./types";
import type { UseConfirmationQueueResult } from "./useConfirmationQueue";

export function useLeadActions(queue: UseConfirmationQueueResult, isEn: boolean) {
  const navigate = useNavigate();
  const { socket } = useSocket();
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [callbackLead, setCallbackLead] = useState<QueueItem | null>(null);
  const [cancelLead, setCancelLead] = useState<QueueItem | null>(null);
  const [historyLead, setHistoryLead] = useState<QueueItem | null>(null);
  const [placeLeads, setPlaceLeads] = useState<AssignTarget[] | null>(null);
  const [outcome, setOutcome] = useState<{ lead: QueueItem; sessionId: string } | null>(null);
  const activeCallRef = useRef<{ lead: QueueItem; sessionId: string } | null>(null);

  useEffect(() => {
    if (!socket) return;
    const onCallEnded = (payload?: { sessionId?: string }) => {
      const active = activeCallRef.current;
      if (!active || !payload?.sessionId || String(payload.sessionId) !== String(active.sessionId)) return;
      setOutcome(active);
    };
    socket.on("telephony:call_ended", onCallEnded);
    return () => {
      socket.off("telephony:call_ended", onCallEnded);
    };
  }, [socket]);

  const openPlaceEvent = useCallback((leads: AssignTarget[]) => {
    setPlaceLeads(leads);
  }, []);

  const runRowAction = useCallback(
    async <T,>(lead: QueueItem, fn: () => Promise<T>): Promise<T> => {
      const key = leadKey(lead);
      setBusyKeys((prev) => new Set(prev).add(key));
      try {
        const result = await fn();
        void queue.refresh();
        void queue.refreshWorkload();
        return result;
      } catch (err) {
        toast.error(errorMessage(err, isEn ? "Action failed" : "فشل تنفيذ الإجراء"));
        throw err;
      } finally {
        setBusyKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [queue.refresh, queue.refreshWorkload, isEn]
  );

  const notifyConfirmed = useCallback(
    (lead: QueueItem) => {
      const options =
        lead.kind === "DEMO_REQUEST"
          ? {
              action: {
                label: isEn ? "Place in event" : "تسكين في فعالية",
                onClick: () =>
                  setPlaceLeads([{ kind: lead.kind, id: lead.id, studentName: lead.studentName }]),
              },
            }
          : undefined;
      toast.success(isEn ? "Lead confirmed" : "تم تأكيد الليد", options);
    },
    [isEn]
  );

  const handleNoAnswer = useCallback(
    (lead: QueueItem) => {
      void runRowAction(lead, async () => {
        await logLeadCall({ kind: lead.kind, id: lead.id, result: "unreached", channel: "PHONE" });
        toast.success(isEn ? "No answer recorded" : "تم تسجيل لم يرد");
      }).catch(() => {});
    },
    [runRowAction, isEn]
  );

  const handleConfirm = useCallback(
    (lead: QueueItem) => {
      void runRowAction(lead, async () => {
        await confirmLeadApi(lead.kind, lead.id);
        notifyConfirmed(lead);
      }).catch(() => {});
    },
    [runRowAction, notifyConfirmed]
  );

  const handleWhatsApp = useCallback(
    (lead: QueueItem) => {
      if (lead.conversationId) {
        navigate(`/whatsapp?conversationId=${encodeURIComponent(lead.conversationId)}`);
      } else {
        const phone = normalizeWhatsAppPhone(lead.phone);
        if (phone) window.open(`https://wa.me/${phone}`, "_blank", "noopener,noreferrer");
      }
      void runRowAction(lead, async () => {
        await logLeadCall({ kind: lead.kind, id: lead.id, channel: "WHATSAPP" });
      }).catch(() => {});
    },
    [navigate, runRowAction]
  );

  const handleAssignOwner = useCallback(
    (lead: QueueItem, userId: string | null) => {
      void runRowAction(lead, async () => {
        await assignLeadOwnerApi(lead.kind, lead.id, userId);
        toast.success(isEn ? "Owner updated" : "تم تحديث المسؤول");
      }).catch(() => {});
    },
    [runRowAction, isEn]
  );

  const handleCallStarted = useCallback((lead: QueueItem, sessionId: string) => {
    activeCallRef.current = { lead, sessionId };
  }, []);

  const handleCallbackSubmit = useCallback(
    (lead: QueueItem, payload: { nextCallbackAt: string; notes: string | null }) =>
      runRowAction(lead, async () => {
        await logLeadCall({
          kind: lead.kind,
          id: lead.id,
          result: "callback",
          channel: "PHONE",
          nextCallbackAt: payload.nextCallbackAt,
          notes: payload.notes,
        });
        toast.success(isEn ? "Callback scheduled" : "تم تحديد موعد المعاودة");
        setCallbackLead(null);
      }),
    [runRowAction, isEn]
  );

  const handleCancelSubmit = useCallback(
    (lead: QueueItem, reason: string | null) =>
      runRowAction(lead, async () => {
        await cancelLeadApi(lead.kind, lead.id, reason);
        toast.success(isEn ? "Lead cancelled" : "تم إلغاء الليد");
        setCancelLead(null);
      }),
    [runRowAction, isEn]
  );

  const handleOutcomeSubmit = useCallback(
    (lead: QueueItem, sessionId: string, payload: OutcomePayload) =>
      runRowAction(lead, async () => {
        const base = { kind: lead.kind, id: lead.id, channel: "TELEPHONY", telephonySessionId: sessionId };
        if (payload.type === "confirm") {
          await logLeadCall({ ...base, result: "reached" });
          await confirmLeadApi(lead.kind, lead.id);
          notifyConfirmed(lead);
        } else if (payload.type === "cancel") {
          await logLeadCall({ ...base, result: "reached" });
          setCancelLead(lead);
        } else if (payload.type === "callback") {
          await logLeadCall({
            ...base,
            result: "callback",
            nextCallbackAt: payload.nextCallbackAt,
            notes: payload.notes,
          });
          toast.success(isEn ? "Callback scheduled" : "تم تحديد موعد المعاودة");
        } else {
          await logLeadCall({ ...base, result: payload.type });
          toast.success(isEn ? "Call outcome saved" : "تم تسجيل نتيجة المكالمة");
        }
        activeCallRef.current = null;
        setOutcome(null);
      }),
    [runRowAction, notifyConfirmed, isEn]
  );

  const actions: LeadActionHandlers = {
    onNoAnswer: handleNoAnswer,
    onConfirm: handleConfirm,
    onOpenCallback: (lead) => setCallbackLead(lead),
    onOpenCancel: (lead) => setCancelLead(lead),
    onOpenHistory: (lead) => setHistoryLead(lead),
    onPlaceEvent: (lead) => {
      if (lead.kind === "DEMO_REQUEST") {
        openPlaceEvent([{ kind: lead.kind, id: lead.id, studentName: lead.studentName }]);
      }
    },
    onWhatsApp: handleWhatsApp,
    onAssignOwner: handleAssignOwner,
    onCallStarted: handleCallStarted,
  };

  const closeOutcome = useCallback(() => {
    activeCallRef.current = null;
    setOutcome(null);
  }, []);

  return {
    busyKeys,
    actions,
    callbackLead,
    setCallbackLead,
    handleCallbackSubmit,
    cancelLead,
    setCancelLead,
    handleCancelSubmit,
    outcome,
    closeOutcome,
    handleOutcomeSubmit,
    placeLeads,
    openPlaceEvent,
    closePlace: () => setPlaceLeads(null),
    historyLead,
    closeHistory: () => setHistoryLead(null),
  };
}

export type UseLeadActionsResult = ReturnType<typeof useLeadActions>;
