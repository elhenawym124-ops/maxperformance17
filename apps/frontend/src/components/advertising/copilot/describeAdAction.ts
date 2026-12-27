import { normalizeToolName } from "../../agent-studio/toolChips";
import type { DraftItem, Message, ToolCall } from "./types";

export interface AdActionRow {
  label: string;
  value: string;
  numeric?: boolean;
}

export interface AdAction {
  title: string;
  rows: AdActionRow[];
}

/** Names the conversation already gave, so a card can say which campaign or draft it is about. */
export interface KnownNames {
  campaigns: Map<string, string>;
  drafts: Map<string, DraftItem>;
}

export function collectKnownNames(messages: Message[]): KnownNames {
  const known: KnownNames = { campaigns: new Map(), drafts: new Map() };
  for (const call of messages.flatMap((message) => message.toolCalls ?? [])) {
    for (const campaign of Array.isArray(call.result?.campaigns) ? call.result.campaigns : []) {
      if (campaign?.id && campaign?.name) known.campaigns.set(String(campaign.id), String(campaign.name));
    }
    for (const draft of Array.isArray(call.result?.drafts) ? call.result.drafts : []) {
      if (draft?.draft_id) known.drafts.set(String(draft.draft_id), draft);
    }
  }
  return known;
}

const amount = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString("en-US") : String(value ?? "");
};

const budgetRow = (label: string, value: unknown): AdActionRow => ({ label, value: amount(value), numeric: true });

/** What will happen once the merchant approves, in their words. */
export function describeAdAction(call: ToolCall, known: KnownNames): AdAction {
  const tool = (call.action_type || normalizeToolName(call)).replace(/\./g, "_");
  const args = call.action_args ?? {};
  const campaignId = String(args.campaign_id ?? "");
  const campaignName = known.campaigns.get(campaignId);
  const campaign: AdActionRow = { label: "الحملة", value: campaignName ?? campaignId, numeric: !campaignName };

  switch (tool) {
    case "facebook_ad_create_full_draft": {
      const angles: any[] = Array.isArray(args.angles) ? args.angles : [];
      return {
        title: args.publish_now ? "تجهيز إعلان ونشره على فيسبوك" : "تجهيز مسودات إعلان",
        rows: angles.flatMap((angle) => [
          { label: "الإعلان", value: String(angle?.headline || angle?.ad_name || "") },
          budgetRow("الميزانية اليومية", angle?.budget_amount ?? 200),
        ]),
      };
    }
    case "facebook_ad_publish_draft": {
      const draft = known.drafts.get(String(args.draft_id ?? ""));
      return {
        title: "نشر إعلان على فيسبوك",
        rows: draft
          ? [{ label: "الإعلان", value: draft.headline }, budgetRow("الميزانية اليومية", draft.budget_amount)]
          : [{ label: "المسودة", value: String(args.draft_id ?? ""), numeric: true }],
      };
    }
    case "facebook_ad_update_status":
      return { title: args.status === "ACTIVE" ? "تشغيل حملة" : "إيقاف حملة", rows: [campaign] };
    case "facebook_ad_update_budget":
      return { title: "تعديل ميزانية حملة", rows: [campaign, budgetRow("الميزانية اليومية الجديدة", args.daily_budget)] };
    case "facebook_ad_schedule_review": {
      const isMetaUpdates = String(args.focus ?? "").toUpperCase() === "META_UPDATES";
      const title = isMetaUpdates
        ? (args.enabled === false ? "إيقاف ملخص تحديثات Meta المجدول" : "جدولة ملخص تحديثات Meta الرسمية")
        : (args.enabled === false ? "إيقاف مراجعة الحملات المجدولة" : "جدولة مراجعة الحملات");
      const mode = String(args.schedule_type ?? "DAILY").toUpperCase();
      const dayLabels: Record<string, string> = {
        SUNDAY: "الأحد",
        MONDAY: "الاثنين",
        TUESDAY: "الثلاثاء",
        WEDNESDAY: "الأربعاء",
        THURSDAY: "الخميس",
        FRIDAY: "الجمعة",
        SATURDAY: "السبت",
      };
      const rows: ActionRow[] =
        mode === "INTERVAL"
          ? [budgetRow("كل كام دقيقة", args.interval_minutes ?? 60)]
          : mode === "WEEKLY"
            ? [
                ...(args.day_of_week
                  ? [{ label: "أسبوعياً يوم", value: dayLabels[String(args.day_of_week).toUpperCase()] || String(args.day_of_week) }]
                  : []),
                { label: "الساعة", value: String(args.target_time || "09:00"), numeric: true },
              ]
            : [{ label: "كل يوم الساعة", value: String(args.target_time || "09:00"), numeric: true }];
      return { title, rows };
    }
    case "record_learned_rule":
    case "facebook_ad_record_learned_rule":
      return {
        title: "حفظ قاعدة للإيجنت",
        rows: [{ label: String(args.rule_title || "القاعدة"), value: String(args.rule_instructions || "") }],
      };
    case "manage_agent_skill":
      return { title: "تعديل مهارة للإيجنت", rows: [{ label: "المهارة", value: String(args.name || "") }] };
    case "update_agent_identity":
      return { title: "تغيير اسم الإيجنت", rows: [{ label: "الاسم الجديد", value: String(args.name || "") }] };
    default:
      return { title: "إجراء محتاج موافقتك", rows: [] };
  }
}
