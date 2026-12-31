import type { CallCycleConfig } from "./types";
import type { UseLeadActionsResult } from "./useLeadActions";
import { leadKey } from "./format";
import { CallbackDialog } from "./CallbackDialog";
import { CancelDialog } from "./CancelDialog";
import { OutcomeDialog } from "./OutcomeDialog";
import { PlaceInEventDialog } from "./PlaceInEventDialog";
import { LeadHistorySheet } from "./LeadHistorySheet";
import { LeadWhatsAppDrawer } from "./LeadWhatsAppDrawer";

interface ConfirmationDialogsProps {
  isEn: boolean;
  callCycle: CallCycleConfig;
  leadActions: UseLeadActionsResult;
  onPlaceDone: () => void;
}

export function ConfirmationDialogs({
  isEn,
  callCycle,
  leadActions,
  onPlaceDone,
}: ConfirmationDialogsProps) {
  const outcome = leadActions.outcome;
  const outcomeBusy = outcome ? leadActions.busyKeys.has(leadKey(outcome.lead)) : false;
  const callbackLead = leadActions.callbackLead;
  const cancelLead = leadActions.cancelLead;

  return (
    <>
      <CallbackDialog
        lead={callbackLead}
        open={callbackLead !== null}
        isEn={isEn}
        busy={callbackLead ? leadActions.busyKeys.has(leadKey(callbackLead)) : false}
        onClose={() => leadActions.setCallbackLead(null)}
        onSubmit={(payload) =>
          callbackLead ? leadActions.handleCallbackSubmit(callbackLead, payload) : Promise.resolve()
        }
      />

      <CancelDialog
        lead={cancelLead}
        open={cancelLead !== null}
        isEn={isEn}
        requireReason={Boolean(callCycle.requireCancelReason)}
        busy={cancelLead ? leadActions.busyKeys.has(leadKey(cancelLead)) : false}
        onClose={() => leadActions.setCancelLead(null)}
        onSubmit={(reason) =>
          cancelLead ? leadActions.handleCancelSubmit(cancelLead, reason) : Promise.resolve()
        }
      />

      <OutcomeDialog
        lead={outcome?.lead || null}
        sessionId={outcome?.sessionId || null}
        open={outcome !== null}
        isEn={isEn}
        busy={outcomeBusy}
        onClose={leadActions.closeOutcome}
        onSubmit={(payload) =>
          outcome ? leadActions.handleOutcomeSubmit(outcome.lead, outcome.sessionId, payload) : Promise.resolve()
        }
      />

      <PlaceInEventDialog
        open={leadActions.placeLeads !== null}
        leads={leadActions.placeLeads || []}
        isEn={isEn}
        onClose={leadActions.closePlace}
        onDone={onPlaceDone}
      />

      <LeadHistorySheet
        lead={leadActions.historyLead}
        open={leadActions.historyLead !== null}
        isEn={isEn}
        onClose={leadActions.closeHistory}
      />

      {leadActions.whatsAppLead !== null ? (
        <LeadWhatsAppDrawer
          lead={leadActions.whatsAppLead}
          open={leadActions.whatsAppLead !== null}
          isEn={isEn}
          onClose={leadActions.closeWhatsApp}
          onMessageSent={leadActions.handleWhatsAppMessageSent}
        />
      ) : null}
    </>
  );
}
