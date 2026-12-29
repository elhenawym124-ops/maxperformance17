import React from "react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";
import { AGENT_TOOL_LABELS } from "../../lib/agentToolLabels";
import { formatDate, getTimeAgo } from "../../utils/dateFormat";
import type { WorkTexts } from "./texts";
import type { WorkItem, WorkKey, WorkSectionState } from "./useWorkSection";

/** Opens an item where it is worked on, in its own company, whichever one is open. */
const linkOf = (key: WorkKey, { id, companyId }: WorkItem): string => {
  const inCompany = (path: string, params: Record<string, string> = {}) =>
    `${path}?${new URLSearchParams({ ...params, switchCompany: companyId })}`;
  if (key === "messages") return inCompany("/unified-inbox", { folder: "unreplied", c: id, co: companyId });
  if (key === "orders") return inCompany("/orders", { search: id });
  if (key === "tasks") return inCompany(`/tasks/${encodeURIComponent(id)}`);
  // This page already lists the requests of every company.
  return "/admin/agent-approvals";
};

const toolName = (tool: string, isEn: boolean) => {
  const key = tool.toLowerCase().replace(/\./g, "_");
  return (!isEn && AGENT_TOOL_LABELS[key]) || key.replace(/_/g, " ");
};

interface Props {
  name: WorkKey;
  icon: LucideIcon;
  state: WorkSectionState;
  showAll?: string;
  t: WorkTexts;
  isEn: boolean;
}

const WorkSection: React.FC<Props> = ({ name, icon: Icon, state, showAll, t, isEn }) => {
  const { data, failed, loading, refresh } = state;
  const waiting = data?.companies.filter(({ count }) => count > 0) ?? [];
  const titleOf = (item: WorkItem) => {
    if (name === "approvals" && item.title) return toolName(item.title, isEn);
    return item.title || t.unnamed;
  };

  return (
    <section aria-label={t.sections[name]} aria-busy={loading} className="border-b border-border/70">
      <div className="flex items-center gap-2.5 px-3 pb-2 pt-4 sm:px-6">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <h2 className="min-w-0 text-sm font-bold">
          {t.sections[name]}
          {t.window[name] && <span className="ms-2 text-xs font-normal text-muted-foreground">{t.window[name]}</span>}
        </h2>
        {data && <span className="font-mono text-sm font-bold tabular-nums">{data.total}</span>}
        {showAll && Boolean(data?.total) && (
          <Link to={showAll} className="ms-auto shrink-0 py-2 text-xs font-medium text-primary underline-offset-4 hover:underline">
            {t.showAll}
          </Link>
        )}
      </div>

      {waiting.length > 0 && (
        <p className="px-3 pb-2 text-xs text-muted-foreground sm:px-6">
          {waiting.map(({ id, name: company, count }, index) => (
            <React.Fragment key={id}>
              {index > 0 && " · "}
              {company} <span className="font-mono tabular-nums">{count}</span>
            </React.Fragment>
          ))}
        </p>
      )}

      {failed && (
        <p className="flex items-center gap-3 px-3 pb-3 text-xs text-destructive sm:px-6">
          {t.failed}
          <button type="button" onClick={() => void refresh()} className="min-h-11 font-medium underline underline-offset-4">
            {t.retry}
          </button>
        </p>
      )}
      {Boolean(data?.missing.length) && (
        <p className="px-3 pb-3 text-xs text-destructive sm:px-6">
          {t.missing} {data?.missing.join(isEn ? ", " : "، ")}
        </p>
      )}

      {!data && !failed && (
        <div className="animate-pulse space-y-3 px-3 pb-4 pt-1 sm:px-6">
          <div className="h-4 w-2/3 rounded bg-muted" />
          <div className="h-4 w-1/2 rounded bg-muted" />
        </div>
      )}
      {data && data.total === 0 && !failed && !data.missing.length && (
        <p className="px-3 pb-4 text-xs text-muted-foreground sm:px-6">{t.nothing}</p>
      )}
      {data && data.items.length > 0 && (
        <ul className="divide-y divide-border/70 border-t border-border/70">
          {data.items.map((item) => (
            <li key={`${item.companyId}:${item.id}`}>
              <Link
                to={linkOf(name, item)}
                className="flex min-h-11 items-center gap-3 px-3 py-2.5 text-foreground transition-colors hover:bg-muted/40 sm:px-6"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{titleOf(item)}</span>
                  {item.detail && <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>}
                </span>
                <span className="max-w-[40%] shrink-0 text-end text-xs text-muted-foreground">
                  <span className="block truncate font-medium text-foreground">{item.companyName}</span>
                  <span className={cn("block truncate", item.late && "text-destructive")}>
                    {name === "tasks"
                      ? item.late && item.at ? `${t.late} · ${formatDate(item.at)}` : t.today
                      : item.at && getTimeAgo(item.at)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default WorkSection;
