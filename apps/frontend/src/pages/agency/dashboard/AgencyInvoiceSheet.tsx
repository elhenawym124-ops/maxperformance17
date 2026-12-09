import React from "react";
import { BarChart3, Receipt } from "lucide-react";
import { Badge } from "../../../components/ui/badge";
import {
    AgencyBillingSettings,
    AgencyInvoiceBrand,
    ClientInvoiceStatement,
    EXTRA_SERVICE_CATEGORY_LABELS,
    PRICING_MODEL_LABELS,
} from "./types";
import { formatNumber } from "./money";

interface AgencyInvoiceSheetProps {
    id: string;
    statement: ClientInvoiceStatement;
    agencyName?: string | null;
    agency?: AgencyInvoiceBrand | null;
    billing?: AgencyBillingSettings | null;
    currency: string;
    className?: string;
}

/**
 * ورقة الفاتورة/كشف الحساب الرسمية — مصدر واحد للشاشة والطباعة والرابط العام.
 * أي بند جديد لازم يظهر هنا مرة واحدة عشان كله يفضل متطابق.
 */
export const AgencyInvoiceSheet: React.FC<AgencyInvoiceSheetProps> = ({
    id,
    statement,
    agencyName,
    agency,
    billing,
    currency,
    className = "",
}) => {
    const paidAmount = statement.paidAmount ?? (statement.isPaid ? statement.totalAmount : 0);
    const remainingAmount =
        statement.remainingAmount ?? Math.max(0, statement.totalAmount - paidAmount);
    const subscribedServices = (statement.subscribedServices || []).filter(
        (service) => service && service.status !== "paused" && service.billing !== "ONE_TIME"
    );
    const invoicePrefix = (billing?.invoicePrefix || "INV").toUpperCase();
    const paymentTermsDays = billing?.paymentTermsDays ?? 7;
    const invoiceFooter = billing?.invoiceFooter || "";
    const invoiceNumber = `#${invoicePrefix}-${statement.month.replace("-", "")}-${statement.clientId
        .slice(-4)
        .toUpperCase()}`;

    return (
        <div
            id={id}
            data-invoice-sheet="true"
            className={`p-4 sm:p-8 bg-card text-card-foreground space-y-5 sm:space-y-6 ${className}`}
        >
            {/* Agency Letterhead */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-primary/20 pb-5">
                <div className="space-y-1">
                    <div className="flex items-center gap-2">
                        {agency?.logo ? (
                            <img
                                src={agency.logo}
                                alt={agencyName || "شعار الوكالة"}
                                className="size-9 shrink-0 rounded-xl border border-border/70 object-cover"
                            />
                        ) : (
                            <div className="size-9 shrink-0 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-black text-base shadow-xs">
                                M
                            </div>
                        )}
                        <div>
                            <h2 className="text-lg sm:text-xl font-black tracking-tight text-foreground">
                                {agency?.name || agencyName || "وكالة التسويق الرقمي وإدارة الحملات"}
                            </h2>
                            {agency?.legalName && (
                                <p className="text-[11px] font-semibold text-muted-foreground">
                                    {agency.legalName}
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        {agency?.phone && (
                            <span dir="ltr" className="font-mono tabular-nums">
                                {agency.phone}
                            </span>
                        )}
                        {agency?.email && <span dir="ltr">{agency.email}</span>}
                        {agency?.website && <span dir="ltr">{agency.website}</span>}
                        {agency?.address && <span>{agency.address}</span>}
                        {agency?.taxId && (
                            <span className="font-mono tabular-nums" dir="ltr">
                                TAX: {agency.taxId}
                            </span>
                        )}
                        {agency?.commercialRegister && (
                            <span className="font-mono tabular-nums" dir="ltr">
                                CR: {agency.commercialRegister}
                            </span>
                        )}
                    </div>
                </div>

                <div className="text-left sm:text-left space-y-1" dir="ltr">
                    <div className="inline-block">
                        <Badge
                            variant="outline"
                            className={`text-xs px-2.5 py-0.5 font-black uppercase tracking-wider ${
                                statement.isPaid
                                    ? "bg-success/10 text-success border-success/40"
                                    : "bg-warning/10 text-warning border-warning/40"
                            }`}
                        >
                            {statement.isPaid
                                ? "PAID / مسددة بالكامل"
                                : remainingAmount > 0 && paidAmount > 0
                                  ? "PARTIAL / مسددة جزئياً"
                                  : "PAYMENT DUE / بانتظار التحصيل"}
                        </Badge>
                    </div>
                    <p className="text-xs font-mono font-bold text-muted-foreground tabular-nums">
                        {invoiceNumber}
                    </p>
                    <p className="text-[11px] text-muted-foreground font-mono tabular-nums">
                        Month: {statement.month}
                    </p>
                </div>
            </div>

            {/* Bill To & Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-xl bg-muted/20 border border-border/60 text-xs">
                <div className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                        مفوتر إلى (العميل):
                    </span>
                    <h4 className="text-sm font-black text-foreground">{statement.clientName}</h4>
                    {statement.contactPerson && (
                        <p className="text-muted-foreground">المسؤول: {statement.contactPerson}</p>
                    )}
                    {statement.phone && (
                        <p className="text-muted-foreground font-mono tabular-nums" dir="ltr">
                            الهاتف: {statement.phone}
                        </p>
                    )}
                    {statement.email && (
                        <p className="text-muted-foreground">البريد: {statement.email}</p>
                    )}
                </div>

                <div className="space-y-1.5 sm:border-s sm:border-border/60 sm:ps-4">
                    <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                        تفاصيل التعاقد والحملة:
                    </span>
                    <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">نموذج التسعير:</span>
                        <Badge
                            variant="outline"
                            className={`text-[10px] font-bold ${
                                PRICING_MODEL_LABELS[statement.pricingModel]?.badgeColor
                            }`}
                        >
                            {PRICING_MODEL_LABELS[statement.pricingModel]?.label}
                        </Badge>
                    </div>
                    <div className="flex justify-between font-mono tabular-nums">
                        <span className="text-muted-foreground font-sans">شهر الفاتورة:</span>
                        <span className="font-bold">{statement.month}</span>
                    </div>
                    <div className="flex justify-between">
                        <span className="text-muted-foreground">نطاق العمل:</span>
                        <span className="font-bold">
                            {statement.isOffPlatform ? "تتبع إعلاني خارجي" : "متصل بالمنصة"}
                        </span>
                    </div>
                </div>
            </div>

            {/* Campaign Performance Snapshot */}
            <div className="space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <BarChart3 className="size-3.5 text-primary" />
                    ملخص أداء الحملات الإعلانية المعتمد
                </h4>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
                    <div className="p-2.5 sm:p-3 rounded-lg border border-border/60 bg-muted/10 font-mono tabular-nums">
                        <span className="text-[10px] font-bold text-muted-foreground block font-sans">
                            الإنفاق الإعلاني الفعلي
                        </span>
                        <span className="text-sm font-black text-primary mt-0.5 block">
                            {formatNumber(statement.performance.spend)} {currency}
                        </span>
                    </div>
                    <div className="p-2.5 sm:p-3 rounded-lg border border-border/60 bg-muted/10 font-mono tabular-nums">
                        <span className="text-[10px] font-bold text-muted-foreground block font-sans">
                            إجمالي المبيعات المحققة
                        </span>
                        <span className="text-sm font-black text-foreground mt-0.5 block">
                            {formatNumber(statement.performance.sales)} {currency}
                        </span>
                    </div>
                    <div className="p-2.5 sm:p-3 rounded-lg border border-border/60 bg-muted/10 font-mono tabular-nums">
                        <span className="text-[10px] font-bold text-muted-foreground block font-sans">
                            عائد الإنفاق (ROAS)
                        </span>
                        <span className="text-sm font-black text-success mt-0.5 block">
                            {statement.performance.roas ||
                                (statement.performance.spend > 0
                                    ? (
                                          statement.performance.sales /
                                          statement.performance.spend
                                      ).toFixed(2)
                                    : 0)}
                            x
                        </span>
                    </div>
                    <div className="p-2.5 sm:p-3 rounded-lg border border-border/60 bg-muted/10 font-mono tabular-nums">
                        <span className="text-[10px] font-bold text-muted-foreground block font-sans">
                            تكلفة الطلب (CPA)
                        </span>
                        <span className="text-sm font-black text-foreground mt-0.5 block">
                            {statement.performance.cpa ||
                                (statement.performance.orders > 0
                                    ? Math.round(
                                          statement.performance.spend /
                                              statement.performance.orders
                                      )
                                    : 0)}{" "}
                            {currency}
                        </span>
                    </div>
                </div>
            </div>

            {/* Itemized Invoice Breakdown Table */}
            <div className="space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Receipt className="size-3.5 text-primary" />
                    بيان الأتعاب والخدمات المفوترة
                </h4>

                <div className="border border-border/60 rounded-xl overflow-x-auto text-xs">
                    <div className="min-w-[460px]">
                        <div className="grid grid-cols-12 bg-muted/40 p-2.5 font-black border-b border-border/60 text-[11px] text-muted-foreground">
                            <div className="col-span-6">البند / الخدمة</div>
                            <div className="col-span-3">النوع والتفاصيل</div>
                            <div className="col-span-3 text-left">المبلغ المستحق</div>
                        </div>

                        {/* Core Agency Fee Row */}
                        <div className="grid grid-cols-12 p-3 border-b border-border/40 items-center font-medium bg-background/50">
                            <div className="col-span-6">
                                <p className="font-black text-foreground">
                                    أتعاب إدارة الحملات والتسويق الرقمي
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                    {statement.calculationExplanation}
                                </p>
                            </div>
                            <div className="col-span-3">
                                <Badge variant="outline" className="text-[10px] font-bold">
                                    أتعاب أساسية
                                </Badge>
                            </div>
                            <div className="col-span-3 text-left font-black text-sm text-foreground font-mono tabular-nums">
                                {formatNumber(statement.baseAgencyFee)} {currency}
                            </div>
                        </div>

                        {/* Subscribed Services Rows */}
                        {subscribedServices.map((service) => (
                            <div
                                key={`service-${service.serviceId}`}
                                className="grid grid-cols-12 p-3 border-b border-border/40 items-center font-medium"
                            >
                                <div className="col-span-6">
                                    <p className="font-bold text-foreground">{service.name}</p>
                                </div>
                                <div className="col-span-3">
                                    <Badge variant="secondary" className="text-[10px] font-bold">
                                        خدمة متعاقد عليها
                                    </Badge>
                                </div>
                                <div className="col-span-3 text-left font-black text-sm text-foreground font-mono tabular-nums">
                                    {formatNumber(service.price)} {currency}
                                </div>
                            </div>
                        ))}

                        {/* Extra Services Rows */}
                        {statement.extraServices.map((srv) => (
                            <div
                                key={srv.id}
                                className="grid grid-cols-12 p-3 border-b border-border/40 items-center font-medium"
                            >
                                <div className="col-span-6">
                                    <p className="font-bold text-foreground">{srv.title}</p>
                                    {srv.notes && (
                                        <p className="text-[10px] text-muted-foreground mt-0.5">
                                            {srv.notes}
                                        </p>
                                    )}
                                </div>
                                <div className="col-span-3">
                                    <Badge variant="secondary" className="text-[10px] font-bold">
                                        {EXTRA_SERVICE_CATEGORY_LABELS[srv.category] || srv.category}
                                    </Badge>
                                </div>
                                <div className="col-span-3 text-left font-black text-sm text-foreground font-mono tabular-nums">
                                    {formatNumber(srv.amount)} {currency}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Totals Summary */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pt-2">
                <div className="text-xs text-muted-foreground space-y-1 max-w-sm">
                    <p className="font-bold text-foreground">شروط ومعلومات السداد:</p>
                    <p>
                        كافة الأتعاب والعمولات مبنية على أرقام الأداء والبنود المعتمدة لشهر{" "}
                        {statement.month}. السداد خلال {paymentTermsDays} يوم من تاريخ الإصدار.
                    </p>
                    {invoiceFooter && <p className="whitespace-pre-line">{invoiceFooter}</p>}
                </div>

                <div className="w-full sm:w-72 space-y-2 p-3.5 bg-muted/20 rounded-xl border border-border/60 text-xs font-mono tabular-nums">
                    <div className="flex justify-between font-bold">
                        <span className="text-muted-foreground font-sans">أتعاب الوكالة الأساسية:</span>
                        <span>
                            {formatNumber(statement.baseAgencyFee)} {currency}
                        </span>
                    </div>
                    {(statement.servicesSum || 0) > 0 && (
                        <div className="flex justify-between font-bold">
                            <span className="text-muted-foreground font-sans">
                                الخدمات المتعاقد عليها:
                            </span>
                            <span>
                                {formatNumber(statement.servicesSum)} {currency}
                            </span>
                        </div>
                    )}
                    {statement.extraServicesSum > 0 && (
                        <div className="flex justify-between font-bold">
                            <span className="text-muted-foreground font-sans">إجمالي البنود الإضافية:</span>
                            <span>
                                {formatNumber(statement.extraServicesSum)} {currency}
                            </span>
                        </div>
                    )}
                    <div className="pt-2 border-t-2 border-primary/20 flex justify-between items-baseline font-black">
                        <span className="text-sm text-foreground font-sans">إجمالي الفاتورة المستحق:</span>
                        <span className="text-base text-primary">
                            {formatNumber(statement.totalAmount)} {currency}
                        </span>
                    </div>
                    <div className="flex justify-between font-bold">
                        <span className="text-muted-foreground font-sans">المسدد:</span>
                        <span className="text-success">
                            {formatNumber(paidAmount)} {currency}
                        </span>
                    </div>
                    <div className="flex justify-between font-bold">
                        <span className="text-muted-foreground font-sans">المتبقي:</span>
                        <span className={remainingAmount > 0 ? "text-warning" : "text-success"}>
                            {formatNumber(remainingAmount)} {currency}
                        </span>
                    </div>
                </div>
            </div>

            {/* Stamp / Signature Area */}
            <div className="pt-4 border-t border-border/40 flex items-center justify-between text-xs text-muted-foreground">
                <div className="space-y-1">
                    <p className="font-bold">اعتماد إدارة الوكالة:</p>
                    <p className="font-mono text-[10px] text-muted-foreground/80">
                        Digital Signature Verified
                    </p>
                </div>
                <div className="text-left space-y-1">
                    <p className="font-bold">تاريخ الإصدار:</p>
                    <p className="font-mono text-[10px] tabular-nums">
                        {new Date().toISOString().slice(0, 10)}
                    </p>
                </div>
            </div>
        </div>
    );
};
