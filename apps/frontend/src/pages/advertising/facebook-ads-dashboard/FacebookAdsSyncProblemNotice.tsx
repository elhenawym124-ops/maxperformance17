import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import type { FacebookAdSyncProblem } from "../../../services/facebookAdsService";

const CONNECTION_PAGE = "/advertising/facebook-ads/connection";

/** [Arabic, English], and whether connecting again is what fixes it. */
const REASONS: Record<FacebookAdSyncProblem["reason"], { text: [string, string]; reconnect: boolean }> = {
  LOGIN_EXPIRED: {
    text: ["انتهى ربط فيسبوك، لذلك توقف تحديث أرقام هذا الحساب.", "The Facebook connection expired, so this account's numbers are not updating."],
    reconnect: true,
  },
  NO_PERMISSION: {
    text: ["فيسبوك رفض قراءة هذا الحساب: الربط الحالي ليس له صلاحية عليه.", "Facebook refused this account: the current connection has no permission on it."],
    reconnect: true,
  },
  NOT_CONNECTED: {
    text: ["لا يوجد ربط إعلانات لهذه الشركة، لذلك توقف تحديث أرقام هذا الحساب.", "This company has no ads connection, so this account's numbers are not updating."],
    reconnect: true,
  },
  ACCOUNT_NOT_REACHED: {
    text: ["هذا الحساب ليس ضمن حسابات فيسبوك المربوط حالياً.", "This account does not belong to the connected Facebook login."],
    reconnect: true,
  },
  BUSY: {
    text: ["فيسبوك لم يستجب في آخر مزامنة، لذلك قد تكون الأرقام قديمة.", "Facebook did not answer the last sync, so the numbers may be old."],
    reconnect: false,
  },
  OTHER: {
    text: ["لم تكتمل آخر مزامنة لهذا الحساب.", "The last sync of this account did not finish."],
    reconnect: false,
  },
};

interface FacebookAdsSyncProblemNoticeProps {
  problem?: FacebookAdSyncProblem | null;
  isEn: boolean;
  syncing: boolean;
  onSync: () => void;
}

const FacebookAdsSyncProblemNotice: React.FC<FacebookAdsSyncProblemNoticeProps> = ({ problem, isEn, syncing, onSync }) => {
  if (!problem) return null;
  const { text, reconnect } = REASONS[problem.reason] ?? REASONS.OTHER;
  const actionClass =
    "inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-transform hover:bg-muted active:scale-[0.97] disabled:opacity-50";

  return (
    <section
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
      <div className="min-w-0 flex-1 basis-48">
        <p>{text[isEn ? 1 : 0]}</p>
        {problem.reason === "OTHER" && problem.message && (
          <p dir="ltr" className="break-words text-start text-muted-foreground">
            {problem.message}
          </p>
        )}
      </div>
      {reconnect ? (
        <Link to={CONNECTION_PAGE} className={actionClass}>
          {isEn ? "Connect Facebook" : "ربط فيسبوك"}
        </Link>
      ) : (
        <button type="button" onClick={onSync} disabled={syncing} className={actionClass}>
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          {isEn ? "Sync" : "مزامنة"}
        </button>
      )}
    </section>
  );
};

export default FacebookAdsSyncProblemNotice;
