import React from "react";
import { Link } from "react-router-dom";
import { inRecordCompany, useRecordCompanyId } from "../../../../services/companyApi";
import { MONO, useT } from "../styles";
import type { TicketLink, TicketOrder } from "../types";

const linkClass =
  "text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded";

export const TicketLinks: React.FC<{ links: TicketLink[]; order: TicketOrder }> = ({ links, order }) => {
  const { t } = useT();
  const recordCompanyId = useRecordCompanyId();
  if (links.length === 0) return null;
  return (
    <ul className="divide-y divide-border/70 border-t border-border/70">
      {links.map((link) => (
        <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
          <span className="text-muted-foreground">{t(`orderTickets.links.${link.kind}`)}</span>
          {link.kind === "RETURN" ? (
            <Link
              to={`/returns?search=${encodeURIComponent(order.orderNumber)}&tab=${link.state === "REVIEWED" ? "reviewed" : "pending"}`}
              className={linkClass}
            >
              {t(`orderTickets.returnState.${link.state}`)}
            </Link>
          ) : link.kind === "EXCHANGE" ? (
            <Link to={inRecordCompany(`/orders/${encodeURIComponent(link.label ?? "")}`, recordCompanyId)} className={linkClass}>
              <bdi dir="ltr" className={MONO}>
                {link.label}
              </bdi>
            </Link>
          ) : (
            <Link to={`/tickets?code=${encodeURIComponent(order.turboTrackingNumber ?? "")}`} className={linkClass}>
              <bdi dir="ltr" className={MONO}>
                {link.label}
              </bdi>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
};

export default TicketLinks;
