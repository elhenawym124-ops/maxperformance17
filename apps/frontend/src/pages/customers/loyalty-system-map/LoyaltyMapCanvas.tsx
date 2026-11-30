import React from "react";
import { History, Info } from "lucide-react";
import {
  MapNode,
  DrawnEdge,
  TimelineStage,
  NodeStatus,
  STAGES,
  STATUS_META,
} from "./types";

interface LoyaltyMapCanvasProps {
  mapRef: React.RefObject<HTMLDivElement | null>;
  nodeRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  edges: DrawnEdge[];
  nodeById: Record<string, MapNode>;
  timelineStages: TimelineStage[];
  setSelectedNode: (node: MapNode) => void;
  setTimelineLog: (tl: TimelineStage) => void;
}

export const LoyaltyMapCanvas: React.FC<LoyaltyMapCanvasProps> = ({
  mapRef,
  nodeRefs,
  edges,
  nodeById,
  timelineStages,
  setSelectedNode,
  setTimelineLog,
}) => {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm dark:border-border dark:bg-muted">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-foreground">
            خريطة الأدوات
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            كل عقدة بحجم متساوٍ … اللون يعبر عن الحالة فقط. الأسهم تمثل التدفق الزمني.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="inline-block h-0.5 w-6 rounded bg-muted" />
            تدفق زمني
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="inline-block h-0.5 w-6 rounded bg-warning" />
            حلقة إعادة استهداف
          </span>
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div ref={mapRef} className="relative min-w-[960px]">
          <svg className="pointer-events-none absolute inset-0 z-0 h-full w-full">
            <defs>
              <marker
                id="loyalty-map-arrow-slate"
                markerWidth="8"
                markerHeight="8"
                refX="7"
                refY="3"
                orient="auto"
              >
                <path d="M0,0 L7,3 L0,6 z" fill="var(--color-muted-foreground)" />
              </marker>
              <marker
                id="loyalty-map-arrow-amber"
                markerWidth="8"
                markerHeight="8"
                refX="7"
                refY="3"
                orient="auto"
              >
                <path d="M0,0 L7,3 L0,6 z" fill="var(--color-warning)" />
              </marker>
            </defs>
            {edges.map((e) => (
              <g key={e.id}>
                <path
                  d={e.d}
                  fill="none"
                  stroke={e.color}
                  strokeWidth="1.5"
                  strokeDasharray={e.loop ? "5 4" : undefined}
                  opacity="0.65"
                  markerEnd={e.marker}
                />
                <text
                  x={e.lx}
                  y={e.ly}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--color-muted-foreground)"
                >
                  {e.label}
                </text>
              </g>
            ))}
          </svg>
          <div className="relative z-10 grid grid-cols-4 gap-x-5">
            {STAGES.map((stage) => {
              const tl = timelineStages.find((t) => t.id === stage.id);
              return (
                <div key={stage.id} className="space-y-3">
                  <div className="rounded-lg border border-dashed border-border px-2 py-1.5 dark:border-border">
                    <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                      <stage.icon className="h-3.5 w-3.5" />
                      {stage.label}
                    </div>
                    {tl && (
                      <div className="mt-1 flex items-center justify-center gap-1 text-[10px] text-muted-foreground/80">
                        <span className="truncate">
                          {tl.date ? `${tl.dateLabel}: ${tl.date}` : tl.note || "غير محدد"}
                        </span>
                        <button
                          onClick={() => setTimelineLog(tl)}
                          title="سجل الأحداث"
                          className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-muted dark:hover:text-muted-foreground"
                        >
                          <History className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                  {stage.nodeIds.map((id) => {
                    const node = nodeById[id];
                    if (!node) return null;
                    const sm = STATUS_META[node.status];
                    return (
                      <div
                        key={node.id}
                        ref={(el) => {
                          nodeRefs.current[node.id] = el;
                        }}
                        className={`h-[132px] cursor-pointer rounded-xl border-2 ${sm.border} bg-card p-3 transition-shadow hover:shadow-md dark:bg-muted`}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedNode(node)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedNode(node);
                          }
                        }}
                      >
                        <div className="flex h-full flex-col">
                          <div className="flex items-center justify-between">
                            <div
                              className={`flex h-9 w-9 items-center justify-center rounded-lg ${sm.iconBg}`}
                            >
                              <node.icon className={`h-4 w-4 ${sm.iconFg}`} />
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${sm.badge}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${sm.dot}`} />
                              {sm.label}
                            </span>
                          </div>
                          <p className="mt-2 text-sm font-bold leading-tight text-foreground">
                            {node.label}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-tight text-muted-foreground">
                            {node.summary}
                          </p>
                          {node.chips && node.chips.length > 0 ? (
                            <div className="mt-auto flex flex-wrap gap-1">
                              {node.chips.map((c) => (
                                <span
                                  key={c}
                                  className="rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground dark:bg-muted dark:text-muted-foreground"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-muted px-4 py-3 dark:border-border dark:bg-muted">
        <span className="text-xs font-bold text-muted-foreground">
          دليل الحالات:
        </span>
        {(["active", "inactive", "warning", "unknown"] as NodeStatus[]).map((s) => (
          <span
            key={s}
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <span className={`h-2.5 w-2.5 rounded-full ${STATUS_META[s].dot}`} />
            {STATUS_META[s].label}
          </span>
        ))}
        <span className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="h-3.5 w-3.5" />
          كل عقدة = أداة واحدة في قسم العملاء
        </span>
      </div>
    </div>
  );
};
