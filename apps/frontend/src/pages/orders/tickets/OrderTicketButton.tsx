import React, { Suspense, lazy, useState } from "react";
import { Ticket } from "lucide-react";
import { useOptionalAuth } from "../../../hooks/useAuthSimple";
import { BTN, useT } from "./styles";

const NewTicketDialog = lazy(() => import("./NewTicketDialog"));

export interface OrderTicketButtonProps {
  orderRef: string;
  orderLabel?: string;
  source: "STAFF" | "CHAT";
  conversationId?: string;
  /** Replaces the default look. */
  className?: string;
  iconOnlyOnPhone?: boolean;
}

const ALL_ORDERS_ROLES = ["OWNER", "SUPER_ADMIN", "COMPANY_ADMIN"];

/** Shown to staff who see orders; the server checks the same. Merchants and affiliates have no tickets. */
const OrderTicketButton: React.FC<OrderTicketButtonProps> = ({
  orderRef,
  orderLabel,
  source,
  conversationId,
  className = BTN,
  iconOnlyOnPhone,
}) => {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const user = useOptionalAuth()?.user;
  const role = user?.role ?? "";
  const allowed = !["MERCHANT", "AFFILIATE"].includes(role)
    && (ALL_ORDERS_ROLES.includes(role) || Boolean(user?.permissions?.includes("orders.view")));
  if (!allowed) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("orderTickets.ticket")}
        title={t("orderTickets.ticket")}
        className={className}
      >
        <Ticket className="size-4 shrink-0" aria-hidden="true" />
        <span className={iconOnlyOnPhone ? "hidden sm:inline" : undefined}>{t("orderTickets.ticket")}</span>
      </button>
      {open ? (
        <Suspense fallback={null}>
          <NewTicketDialog
            open
            onClose={() => setOpen(false)}
            orderRef={orderRef}
            orderLabel={orderLabel}
            source={source}
            conversationId={conversationId}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export default OrderTicketButton;
