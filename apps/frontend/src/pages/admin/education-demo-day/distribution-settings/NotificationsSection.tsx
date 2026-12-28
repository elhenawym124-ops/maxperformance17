import type { DistributionConfig } from "./types";
import { SettingsSection } from "./SettingsSection";
import { SwitchRow } from "./SettingsFields";

export function NotificationsSection({
  config,
  isEn,
  onChange,
}: {
  config: DistributionConfig;
  isEn: boolean;
  onChange: (patch: Partial<DistributionConfig>) => void;
}) {
  return (
    <SettingsSection title={isEn ? "Notifications" : "إشعارات"}>
      <div className="flex flex-col gap-2">
        <SwitchRow
          label={isEn ? "Notify assigned employee" : "إشعار للموظف مع كل عميل جديد"}
          checked={config.notifyAssignee}
          onChange={(next) => onChange({ notifyAssignee: next })}
        />
        <SwitchRow
          label={isEn ? "Sync CRM customer owner" : "الموظف يبقى مسؤول العميل في صفحة العملاء"}
          checked={config.syncCustomerOwner}
          onChange={(next) => onChange({ syncCustomerOwner: next })}
        />
      </div>
    </SettingsSection>
  );
}
