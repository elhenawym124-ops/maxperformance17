import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { sandboxApi } from "../ai-agent-sandbox/services/sandboxApi";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import type { AgentItem } from "./types";
import { AgentUpdateBanner } from "./AgentUpdateBanner";

interface AgentUpdatesListProps {
  agents: AgentItem[];
}

type TemplateUpdate = NonNullable<AgentProfileResponse["update"]>;

/** A profile per agent is the only source of template drift, so the list is read on demand. */
export const AgentUpdatesList: React.FC<AgentUpdatesListProps> = ({ agents }) => {
  const { t } = useTranslation();
  const [nonce, setNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Array<{ agent: AgentItem; update: TemplateUpdate }>>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      const results = await Promise.allSettled(agents.map((agent) => sandboxApi.getAgentProfile(agent.id)));
      if (!active) return;
      setItems(
        results.flatMap((result, index) => {
          const agent = agents[index];
          const update = result.status === "fulfilled" ? result.value?.update : undefined;
          return agent && update?.available ? [{ agent, update }] : [];
        }),
      );
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [agents, nonce]);

  if (loading) {
    return (
      <div className="space-y-2" role="status" aria-label={t("common.loading", "جاري التحميل")}>
        {[0, 1].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded-xl bg-card" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-border/70 bg-card p-4 text-center text-xs text-muted-foreground">
        {t("agentProfiles.settings.upToDate", "كل الوكلاء على آخر نسخة من قوالبهم")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map(({ agent, update }) => (
        <div key={agent.id} className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
          <p className="truncate px-3 pt-2.5 text-[13px] font-semibold text-foreground" dir="auto">
            {agent.name}
          </p>
          <AgentUpdateBanner
            agentId={agent.id}
            update={update}
            onUpdated={() => setNonce((value) => value + 1)}
          />
        </div>
      ))}
    </div>
  );
};
