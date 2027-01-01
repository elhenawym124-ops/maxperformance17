import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { playTicketNotificationChime } from "../../../tickets/turbo/ticketSoundUtils";
import { getStatusDisplay } from "../../../../utils/statusRegistry";
import { usePreparationRequestsContext } from "./context";
import { timeAgo, type TFn } from "./helpers";
import PreparationRequestChanges from "./PreparationRequestChanges";
import { RequestTypeTag } from "./RequestTags";
import { formatTime } from "../batches/helpers";

export const SNOOZE_MS = 2 * 60 * 1000;

const btn =
  "inline-flex min-h-10 items-center justify-center rounded-lg px-3.5 py-1.5 text-sm font-medium transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50";

export const stageLabel = (stage: string | null, t: TFn) => {
  if (!stage) return "";
  const info = getStatusDisplay(stage);
  return t(info.labelKey, { defaultValue: info.label });
};

export const PreparationRequestDialog: React.FC = () => {
  const { t } = useTranslation();
  const ctx = usePreparationRequestsContext();
  const { pending, focusId, setFocusId, reasons, busy } = ctx;
  const [hidden, setHidden] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCount = useRef(0);
  pendingCount.current = pending.length;

  const target = (focusId && pending.find((r) => r.id === focusId)) || pending[0];
  const targetId = target?.id;

  useEffect(() => {
    setRejecting(false);
    setCode("");
    setNote("");
    setError(false);
  }, [targetId]);

  useEffect(() => {
    if (focusId) setHidden(false);
  }, [focusId]);

  // "Later" is for the requests already seen: a new one opens the popup again.
  const pendingIds = pending.map((r) => r.id).join("|");
  const seenIds = useRef(pendingIds);
  useEffect(() => {
    const seen = seenIds.current.split("|");
    seenIds.current = pendingIds;
    if (pendingIds && pendingIds.split("|").some((id) => !seen.includes(id))) setHidden(false);
  }, [pendingIds]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const snooze = useCallback(() => {
    setHidden(true);
    setFocusId(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setHidden(false);
      if (pendingCount.current > 0) playTicketNotificationChime();
    }, SNOOZE_MS);
  }, [setFocusId]);

  if (!ctx.enabled || !target || hidden || ctx.paused) return null;

  const others = pending.length - 1;
  const reasonOptions = Object.entries(reasons[target.type] ?? {});
  const done = async (ok: Promise<boolean>) => {
    if (await ok) setFocusId(null);
  };

  const confirmReject = () => {
    if (!code) {
      setError(true);
      return;
    }
    void done(
      ctx.reject({ id: target.id, version: target.updatedAt, code, note: note.trim() || undefined }),
    );
  };

  return (
    <AlertDialog open onOpenChange={() => undefined}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto data-[size=default]:sm:max-w-md">
        <AlertDialogHeader className="space-y-1.5">
          <div className="flex items-center gap-2">
            <RequestTypeTag type={target.type} />
            {others > 0 ? (
              <span className="text-xs text-muted-foreground">
                {t("preparation.requests.remaining", { count: others })}
              </span>
            ) : null}
          </div>
          <AlertDialogTitle className="font-mono tabular-nums">
            <bdi dir="ltr">#{target.order.orderNumber}</bdi>
          </AlertDialogTitle>
          <p className="text-xs text-muted-foreground">
            {[
              stageLabel(target.stage, t),
              target.requestedByName,
              timeAgo(target.createdAt, t),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {target.order.handedAt ? (
            <p className="text-xs font-semibold text-warning">
              {t("preparation.batches.handedLine", { time: formatTime(target.order.handedAt) })}
            </p>
          ) : null}
        </AlertDialogHeader>

        {target.reason ? <p className="text-sm text-foreground">{target.reason}</p> : null}
        <PreparationRequestChanges
          changes={target.changes}
          showReprint={target.type === "EDIT" && target.order.printCount > 0}
        />

        {rejecting ? (
          <div className="space-y-2">
            <select
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError(false);
              }}
              aria-label={String(t("preparation.requests.rejectReason"))}
              className="h-10 w-full rounded-lg border border-border/70 bg-background px-2 text-sm text-foreground"
            >
              <option value="">{t("preparation.requests.rejectReasonPlaceholder")}</option>
              {reasonOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {t("preparation.requests.reasonRequired")}
              </p>
            ) : null}
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder={String(t("preparation.requests.rejectNote"))}
              className="w-full rounded-lg border border-border/70 bg-background px-2 py-1.5 text-sm text-foreground"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={confirmReject}
                className={`${btn} flex-1 bg-destructive text-destructive-foreground`}
              >
                {t("preparation.requests.confirmReject")}
              </button>
              <button
                type="button"
                onClick={() => setRejecting(false)}
                className={`${btn} border border-border/70 bg-card text-foreground`}
              >
                {t("preparation.requests.back")}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void done(ctx.approve(target))}
                className={`${btn} flex-1 bg-primary text-primary-foreground`}
              >
                {t(
                  target.type === "CANCEL"
                    ? "preparation.requests.doneCancel"
                    : "preparation.requests.doneEdit",
                )}
              </button>
              <button
                type="button"
                onClick={() => setRejecting(true)}
                className={`${btn} border border-border/70 bg-card text-foreground`}
              >
                {t("preparation.requests.reject")}
              </button>
            </div>
            <button
              type="button"
              onClick={snooze}
              className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
            >
              {t("preparation.requests.later")}
            </button>
          </div>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default PreparationRequestDialog;
