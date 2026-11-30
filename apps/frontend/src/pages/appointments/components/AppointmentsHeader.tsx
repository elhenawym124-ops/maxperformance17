import React from "react";
import { CalendarDaysIcon, PlusIcon } from "@heroicons/react/24/outline";

interface AppointmentsHeaderProps {
  onOpenCreateModal: () => void;
}

export const AppointmentsHeader: React.FC<AppointmentsHeaderProps> = ({
  onOpenCreateModal,
}) => {
  return (
    <div className="mb-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center">
            <CalendarDaysIcon className="h-8 w-8 text-primary me-3" />
            إدارة المواعيد والتقويم
          </h1>
          <p className="mt-2 text-muted-foreground">
            جدولة ومتابعة المواعيد مع العملاء
          </p>
        </div>
        <button
          onClick={onOpenCreateModal}
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-primary-foreground bg-primary hover:bg-primary/90 transition-colors"
        >
          <PlusIcon className="h-5 w-5 me-2" />
          موعد جديد
        </button>
      </div>
    </div>
  );
};
