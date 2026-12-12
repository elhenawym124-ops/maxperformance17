import { ExternalLink, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { asNumber, asPercentValue } from "./labels";
import { BandHeader, EmptyState, HAIRLINE_GRID, Money, StatCell, BAND } from "./primitives";

const L = (isEn: boolean, ar: string, en: string) => (isEn ? en : ar);

const channelClass = (channel: string) =>
  channel === "WHATSAPP"
    ? "border-success/25 bg-success/10 text-success"
    : channel === "FACEBOOK" || channel === "MESSENGER"
      ? "border-petrol/25 bg-petrol/10 text-petrol"
      : "border-border bg-muted text-muted-foreground";

function Channel({ channel, label }: { channel: string; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium",
        channelClass(channel),
      )}
    >
      {label}
    </span>
  );
}

export default function AttributionView({ attribution, isEn }: { attribution: any; isEn: boolean }) {
  const summary = attribution?.summary ?? {};
  const campaigns: any[] = Array.isArray(attribution?.campaigns) ? attribution.campaigns : [];

  return (
    <>
      <BandHeader
        title={L(isEn, "تتبع الحملات", "Campaign attribution")}
        trailing={
          <a
            href="/admin/education/demo-day"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-foreground underline-offset-4 hover:underline"
          >
            <Users className="size-3.5" />
            {L(isEn, "مسجلو الديمو داي", "Demo day leads")}
            <ExternalLink className="size-3" />
          </a>
        }
      />

      <div className={cn(HAIRLINE_GRID, "grid-cols-2 lg:grid-cols-4")}>
        <StatCell label={L(isEn, "الليدات", "Leads")} value={asNumber(summary.totalLeads)} />
        <StatCell
          label={L(isEn, "حضروا الديمو", "Attended")}
          value={asNumber(summary.totalAttended)}
          hint={`(${asPercentValue(summary.overallAttendanceRate).toFixed(1)}%)`}
        />
        <StatCell
          label={L(isEn, "اشتركوا", "Converted")}
          value={asNumber(summary.totalConverted)}
          hint={`(${asPercentValue(summary.overallConversionRate).toFixed(1)}%)`}
        />
        <StatCell label={L(isEn, "الإيراد", "Revenue")} value={<Money value={summary.totalRevenue} isEn={isEn} />} />
      </div>

      <div className={BAND}>
        {campaigns.length === 0 ? (
          <EmptyState
            title={L(isEn, "لا توجد حملات مسجلة في هذه الفترة", "No campaign data for this period")}
            hint={L(
              isEn,
              "أي ليد يوصل من إعلان فيسبوك أو رابط واتساب أو الموقع يظهر هنا بمصدره.",
              "Leads arriving from a Facebook ad, WhatsApp link, or the website appear here with their source.",
            )}
          />
        ) : (
          <>
            <ul className="divide-y divide-border/60 sm:hidden">
              {campaigns.map((campaign, index) => (
                <li key={index} className="px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-xs font-semibold text-foreground">{campaign.campaignName}</span>
                    <Channel channel={campaign.channel} label={campaign.channelLabel} />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                    <span>
                      {asNumber(campaign.leadsCount)} {L(isEn, "ليد", "leads")}
                    </span>
                    <span>
                      {asNumber(campaign.attendedCount)} {L(isEn, "حضور", "attended")}
                    </span>
                    <span>
                      {asNumber(campaign.convertedCount)} {L(isEn, "مشترك", "converted")}
                    </span>
                    <span className="font-semibold text-foreground">
                      <Money value={campaign.revenueGenerated} isEn={isEn} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] font-medium text-muted-foreground">
                    <th className="px-4 py-2 text-start font-medium">{L(isEn, "الحملة", "Campaign")}</th>
                    <th className="px-4 py-2 text-start font-medium">{L(isEn, "القناة", "Channel")}</th>
                    <th className="px-4 py-2 text-end font-medium">{L(isEn, "ليدات", "Leads")}</th>
                    <th className="px-4 py-2 text-end font-medium">{L(isEn, "حضور", "Attended")}</th>
                    <th className="px-4 py-2 text-end font-medium">{L(isEn, "مشتركين", "Converted")}</th>
                    <th className="px-4 py-2 text-end font-medium">{L(isEn, "تحويل", "Rate")}</th>
                    <th className="px-4 py-2 text-end font-medium">{L(isEn, "إيراد", "Revenue")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {campaigns.map((campaign, index) => (
                    <tr key={index} className="transition-colors hover:bg-muted/40">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-foreground">{campaign.campaignName}</div>
                        {campaign.adId || campaign.postId ? (
                          <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                            {campaign.adId ? `ad ${campaign.adId}` : ""}
                            {campaign.adId && campaign.postId ? " · " : ""}
                            {campaign.postId ? `post ${campaign.postId}` : ""}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5">
                        <Channel channel={campaign.channel} label={campaign.channelLabel} />
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono tabular-nums">{asNumber(campaign.leadsCount)}</td>
                      <td className="px-4 py-2.5 text-end font-mono tabular-nums">{asNumber(campaign.attendedCount)}</td>
                      <td className="px-4 py-2.5 text-end font-mono tabular-nums text-success">
                        {asNumber(campaign.convertedCount)}
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono tabular-nums text-muted-foreground">
                        {asPercentValue(campaign.conversionRate).toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono font-semibold tabular-nums text-foreground">
                        <Money value={campaign.revenueGenerated} isEn={isEn} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
