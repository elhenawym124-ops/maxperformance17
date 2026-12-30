import { Link, useNavigate } from "react-router-dom";
import {
  contractEndingLabel,
  currencyUnit,
  formatDate,
  isContractEnded,
  kindLabel,
  money,
  schoolTypeLabel,
} from "./format";
import type { PartnerWithBalance } from "./types";

const CommissionText = ({ partner, isEn }: { partner: PartnerWithBalance; isEn: boolean }) =>
  partner.commissionType === "PERCENTAGE" ? (
    <span className="font-mono tabular-nums">{partner.commissionValue}%</span>
  ) : (
    <>
      <span className="font-mono tabular-nums">{money(partner.commissionValue)}</span>{" "}
      <span>{isEn ? "EGP / payment" : "ج.م / دفعة"}</span>
    </>
  );

const ContractText = ({ partner, isEn }: { partner: PartnerWithBalance; isEn: boolean }) => {
  if (isContractEnded(partner)) {
    return <span className="text-muted-foreground">{isEn ? "Ended" : "منتهي"}</span>;
  }
  if (!partner.contractEnd) return <span>{isEn ? "Open" : "مفتوح"}</span>;
  const ending = contractEndingLabel(partner, isEn);
  if (ending) return <span className="font-medium text-warning">{ending}</span>;
  return <span className="font-mono tabular-nums">{formatDate(partner.contractEnd)}</span>;
};

const StatusBadge = ({ isActive, isEn }: { isActive: boolean; isEn: boolean }) => (
  <span
    className={`inline-flex shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
      isActive
        ? "border-success/20 bg-success/10 text-success"
        : "border-border/70 bg-muted text-muted-foreground"
    }`}
  >
    {isActive ? (isEn ? "Active" : "نشط") : isEn ? "Paused" : "موقوف"}
  </span>
);

const RequestBadge = ({ isEn }: { isEn: boolean }) => (
  <span className="inline-flex shrink-0 rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning">
    {isEn ? "Payout request" : "طلب صرف"}
  </span>
);

const dueTone = (value: number) =>
  value > 0 ? "text-warning" : value < 0 ? "text-destructive" : "text-foreground";

const partnerSubline = (partner: PartnerWithBalance, isEn: boolean) =>
  partner.kind === "SCHOOL"
    ? [kindLabel(partner.kind, isEn), schoolTypeLabel(partner.schoolType, isEn)]
        .filter(Boolean)
        .join(" · ")
    : kindLabel(partner.kind, isEn);

export function PartnerListView({ partners, isEn }: { partners: PartnerWithBalance[]; isEn: boolean }) {
  const navigate = useNavigate();
  const unit = currencyUnit(isEn);

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-start text-xs">
          <thead className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 text-start font-medium">{isEn ? "Name" : "الاسم"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Code" : "الكود"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Commission" : "العمولة"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Students" : "الطلاب"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Due" : "مستحق"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Pending" : "معلّق"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Contract" : "العقد"}</th>
              <th className="px-4 py-2.5 text-start font-medium">{isEn ? "Status" : "الحالة"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {partners.map((partner) => {
              const due = Number(partner.balance?.due) || 0;
              const pending = Number(partner.balance?.pending) || 0;
              const students = Number(partner.balance?.students) || 0;
              const href = `/admin/education/partners/${partner.id}`;
              return (
                <tr
                  key={partner.id}
                  onClick={() => navigate(href)}
                  className="cursor-pointer transition-colors hover:bg-muted/30"
                >
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        to={href}
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-foreground hover:text-primary"
                      >
                        {partner.name}
                      </Link>
                      {partner.pendingRequest ? <RequestBadge isEn={isEn} /> : null}
                    </div>
                    <span className="text-[11px] text-muted-foreground">{partnerSubline(partner, isEn)}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span dir="ltr" className="inline-block font-mono tabular-nums text-foreground">
                      {partner.code}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-foreground">
                    <CommissionText partner={partner} isEn={isEn} />
                  </td>
                  <td className="px-3 py-3 font-mono tabular-nums text-foreground">{students}</td>
                  <td className={`whitespace-nowrap px-3 py-3 font-semibold ${dueTone(due)}`}>
                    <span className="font-mono tabular-nums">{money(due)}</span>{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">{unit}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-foreground">
                    <span className="font-mono tabular-nums">{money(pending)}</span>{" "}
                    <span className="text-[10px] text-muted-foreground">{unit}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-foreground">
                    <ContractText partner={partner} isEn={isEn} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge isActive={partner.isActive} isEn={isEn} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-border/70 md:hidden">
        {partners.map((partner) => {
          const due = Number(partner.balance?.due) || 0;
          const pending = Number(partner.balance?.pending) || 0;
          const students = Number(partner.balance?.students) || 0;
          return (
            <Link
              key={partner.id}
              to={`/admin/education/partners/${partner.id}`}
              className="block space-y-1.5 px-3.5 py-3 transition-colors hover:bg-muted/30 active:bg-muted/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-foreground">{partner.name}</p>
                    {partner.pendingRequest ? <RequestBadge isEn={isEn} /> : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {partnerSubline(partner, isEn)} ·{" "}
                    <span dir="ltr" className="inline-block font-mono tabular-nums">
                      {partner.code}
                    </span>
                  </p>
                </div>
                <StatusBadge isActive={partner.isActive} isEn={isEn} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
                <span className="text-muted-foreground">
                  <CommissionText partner={partner} isEn={isEn} /> ·{" "}
                  <span className="font-mono tabular-nums">{students}</span>{" "}
                  {isEn ? "students" : "طالب"} · <ContractText partner={partner} isEn={isEn} />
                </span>
                <span className="flex items-center gap-2.5">
                  {pending > 0 ? (
                    <span className="text-muted-foreground">
                      {isEn ? "Pending" : "معلّق"}{" "}
                      <span className="font-mono tabular-nums">{money(pending)}</span> {unit}
                    </span>
                  ) : null}
                  <span className={`font-semibold ${dueTone(due)}`}>
                    {isEn ? "Due" : "مستحق"}{" "}
                    <span className="font-mono tabular-nums">{money(due)}</span>{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">{unit}</span>
                  </span>
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
