import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  AdjustmentsHorizontalIcon,
  ArrowRightIcon,
  ArrowsRightLeftIcon,
  BeakerIcon,
  Square3Stack3DIcon,
} from "@heroicons/react/24/outline";
import DistributionGroupsPanel from "./components/DistributionGroupsPanel";
import DistributionSimulatorPanel from "./components/DistributionSimulatorPanel";
import CarrierEligibilityPanel from "./distribution-ui/CarrierEligibilityPanel";

const TABS = [
  { id: "groups", label: "المجموعات", icon: Square3Stack3DIcon },
  { id: "simulator", label: "المحاكي", icon: BeakerIcon },
  { id: "carriers", label: "أهلية الشركات", icon: AdjustmentsHorizontalIcon },
] as const;

type TabId = (typeof TABS)[number]["id"];

const AutoDistributionRules: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>("groups");
  const [groupSummary, setGroupSummary] = useState({ total: 0, active: 0 });
  return (
    <div
      className="mx-auto w-full max-w-[1440px] selection:bg-petrol selection:text-on-petrol"
      dir="rtl"
    >
      <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-2xs">
        <header className="bg-petrol text-on-petrol">
          <div className="flex items-center gap-2.5 px-4 py-3.5 sm:gap-3 sm:px-5 sm:py-4">
            <Link
              to="/shipping-companies"
              aria-label="العودة إلى شركات الشحن"
              className="inline-flex size-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-on-petrol/20 bg-on-petrol/5 text-xs font-medium text-on-petrol transition-colors hover:bg-on-petrol/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-on-petrol/70 active:scale-[0.98] sm:h-9 sm:w-auto sm:px-3"
            >
              <ArrowRightIcon className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">شركات الشحن</span>
            </Link>
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <span
                className="hidden size-10 shrink-0 items-center justify-center rounded-xl bg-on-petrol/10 text-on-petrol ring-1 ring-inset ring-on-petrol/15 sm:flex"
                aria-hidden="true"
              >
                <ArrowsRightLeftIcon className="size-5" />
              </span>
              <h1 className="min-w-0 truncate text-xl font-bold tracking-tight text-on-petrol sm:text-2xl">
                التوزيع التلقائي للشحن
              </h1>
            </div>
          </div>
        </header>

        <div className="border-b border-border/60 bg-card px-1.5 sm:px-3">
          <div role="group" aria-label="أقسام التوزيع" className="grid grid-cols-3">
            {TABS.map((tab) => {
              const TabIcon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`distribution-tab-${tab.id}`}
                  type="button"
                  aria-pressed={active}
                  aria-controls={`distribution-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex h-12 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-[11px] font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petrol/70 sm:gap-2 sm:px-3 sm:text-xs ${
                    active
                      ? "bg-petrol-tint/45 text-petrol"
                      : "text-muted-foreground hover:bg-muted/30 hover:text-foreground"
                  }`}
                >
                  <TabIcon className="size-3.5 shrink-0 sm:size-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.id === "groups" ? (
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 font-mono text-[10px] font-semibold tabular-nums ${
                        active
                          ? "bg-petrol text-on-petrol"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {groupSummary.total}
                    </span>
                  ) : null}
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-persimmon"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div
            id="distribution-panel-groups"
            role="region"
            aria-labelledby="distribution-tab-groups"
            hidden={activeTab !== "groups"}
          >
            <DistributionGroupsPanel onSummaryChange={setGroupSummary} />
          </div>
          <div
            id="distribution-panel-simulator"
            role="region"
            aria-labelledby="distribution-tab-simulator"
            hidden={activeTab !== "simulator"}
          >
            <DistributionSimulatorPanel />
          </div>
          <div
            id="distribution-panel-carriers"
            role="region"
            aria-labelledby="distribution-tab-carriers"
            hidden={activeTab !== "carriers"}
          >
            <CarrierEligibilityPanel />
          </div>
        </div>
      </section>
    </div>
  );
};

export default AutoDistributionRules;
