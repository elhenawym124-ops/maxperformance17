import React from "react";
import { AppointmentFilters } from "./types";
import { DateInput } from '../../../components/ui/DateInput';

interface AppointmentsFiltersProps {
  filters: AppointmentFilters;
  onFilterChange: (filters: AppointmentFilters) => void;
  onResetFilters: () => void;
}

export const AppointmentsFilters: React.FC<AppointmentsFiltersProps> = ({
  filters,
  onFilterChange,
  onResetFilters,
}) => {
  return (
    <div className="bg-card shadow rounded-lg p-6 mb-8 border border-border/70">
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <div>
          <label className="block text-sm font-medium text-foreground mb-2">
            الحالة
          </label>
          <select
            value={filters.status}
            onChange={(e) =>
              onFilterChange({ ...filters, status: e.target.value })
            }
            className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            style={{ colorScheme: "light" }}
          >
            <option
              value=""
              className="bg-card text-card-foreground"
            >
              جميع الحالات
            </option>
            <option
              value="pending"
              className="bg-card text-card-foreground"
            >
              في الانتظار
            </option>
            <option
              value="confirmed"
              className="bg-card text-card-foreground"
            >
              مؤكد
            </option>
            <option
              value="completed"
              className="bg-card text-card-foreground"
            >
              مكتمل
            </option>
            <option
              value="cancelled"
              className="bg-card text-card-foreground"
            >
              ملغي
            </option>
            <option
              value="no_show"
              className="bg-card text-card-foreground"
            >
              لم يحضر
            </option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-2">
            الموظف
          </label>
          <select
            value={filters.staffId}
            onChange={(e) =>
              onFilterChange({ ...filters, staffId: e.target.value })
            }
            className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            style={{ colorScheme: "light" }}
          >
            <option
              value=""
              className="bg-card text-card-foreground"
            >
              جميع الموظفين
            </option>
            <option
              value="1"
              className="bg-card text-card-foreground"
            >
              أحمد المدير
            </option>
            <option
              value="2"
              className="bg-card text-card-foreground"
            >
              سارة المستشارة
            </option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-2">
            النوع
          </label>
          <select
            value={filters.type}
            onChange={(e) =>
              onFilterChange({ ...filters, type: e.target.value })
            }
            className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            style={{ colorScheme: "light" }}
          >
            <option
              value=""
              className="bg-card text-card-foreground"
            >
              جميع الأنواع
            </option>
            <option
              value="consultation"
              className="bg-card text-card-foreground"
            >
              استشارة
            </option>
            <option
              value="training"
              className="bg-card text-card-foreground"
            >
              تدريب
            </option>
            <option
              value="meeting"
              className="bg-card text-card-foreground"
            >
              اجتماع
            </option>
            <option
              value="demo"
              className="bg-card text-card-foreground"
            >
              عرض توضيحي
            </option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-2">
            من تاريخ
          </label>
          <DateInput
            value={filters.dateFrom}
            onChange={(e) =>
              onFilterChange({ ...filters, dateFrom: e.target.value })
            }
            className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-2">
            إلى تاريخ
          </label>
          <DateInput
            value={filters.dateTo}
            onChange={(e) =>
              onFilterChange({ ...filters, dateTo: e.target.value })
            }
            className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>

      <div className="mt-4">
        <button
          onClick={onResetFilters}
          className="px-4 py-2 bg-muted text-foreground rounded-md hover:bg-muted/70 focus:outline-none focus:ring-2 focus:ring-ring transition-colors"
        >
          إعادة تعيين
        </button>
      </div>
    </div>
  );
};
