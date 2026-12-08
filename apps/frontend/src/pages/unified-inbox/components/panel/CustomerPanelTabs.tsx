import React from 'react';
import { useTranslation } from 'react-i18next';
import type { CustomerPanelTab } from '../../types/unifiedInboxViewTypes';

interface CustomerPanelTabsProps {
  activeTab: CustomerPanelTab;
  onTabChange: (tab: CustomerPanelTab) => void;
  ordersCount: number;
  timelineCount: number;
}

const TAB_DEFINITIONS = [
  { id: 'info' as CustomerPanelTab, labelKey: 'unifiedInbox.info' as const },
  { id: 'orders' as CustomerPanelTab, labelKey: 'unifiedInbox.orders' as const },
  {
    id: 'timeline' as CustomerPanelTab,
    labelKey: 'unifiedInbox.activity' as const,
  },
  { id: 'agent' as CustomerPanelTab, labelKey: 'unifiedInbox.agent' as const },
];

const TAB_FALLBACK_LABEL: Partial<Record<CustomerPanelTab, string>> = {
  agent: 'الأيجنت',
};

export const CustomerPanelTabs: React.FC<CustomerPanelTabsProps> = ({
  activeTab,
  onTabChange,
  ordersCount,
  timelineCount,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};

  const countFor = (tab: CustomerPanelTab): number =>
    tab === 'orders' ? ordersCount : tab === 'timeline' ? timelineCount : 0;

  return (
    <div
      className="mp-panel-tabs"
      role="tablist"
      aria-label={t('unifiedInbox.profile')}
    >
      {TAB_DEFINITIONS.map((tab) => {
        const count = countFor(tab.id);
        const selected = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`mp-panel-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`mp-panel-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className="mp-panel-tab"
            onClick={() => onTabChange(tab.id)}
          >
            <span className="mp-panel-tab-label">
              {t(tab.labelKey, { defaultValue: TAB_FALLBACK_LABEL[tab.id] ?? tab.labelKey })}
            </span>
            {count > 0 ? (
              <span className="mp-panel-tab-count">{count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};

export default CustomerPanelTabs;
