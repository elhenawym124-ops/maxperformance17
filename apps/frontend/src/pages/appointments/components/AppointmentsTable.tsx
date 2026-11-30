import React from "react";
import {
  CalendarDaysIcon,
  EyeIcon,
  UserIcon,
  MapPinIcon,
} from "@heroicons/react/24/outline";
import { Appointment } from "./types";
import {
  getStatusColor,
  getStatusIcon,
  getStatusText,
  getTypeText,
} from "./helpers";

interface AppointmentsTableProps {
  appointments: Appointment[];
  formatDate: (date: string) => string;
  onViewAppointment: (appointment: Appointment) => void;
  onUpdateStatus: (id: string, status: string) => void;
}

export const AppointmentsTable: React.FC<AppointmentsTableProps> = ({
  appointments,
  formatDate,
  onViewAppointment,
  onUpdateStatus,
}) => {
  return (
    <div className="bg-card shadow rounded-lg overflow-hidden border border-border/70">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border">
          <thead className="bg-muted/40">
            <tr>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                العنوان
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                العميل
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                الموظف
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                التاريخ والوقت
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                النوع
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                الحالة
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                المكان
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                الإجراءات
              </th>
            </tr>
          </thead>
          <tbody className="bg-card divide-y divide-border">
            {appointments.map((appointment) => (
              <tr
                key={appointment.id}
                className="hover:bg-muted/50 transition-colors"
              >
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm font-medium text-foreground">
                    {appointment.title}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {appointment.description?.substring(0, 50) || ""}...
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center">
                    <UserIcon className="h-5 w-5 text-muted-foreground me-2" />
                    <div>
                      <div className="text-sm font-medium text-foreground">
                        {appointment.customerName}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {appointment.customerPhone}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-foreground">
                  {appointment.staffName}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm text-foreground">
                    {formatDate(appointment.appointmentDate)}
                  </div>
                  <div className="text-sm text-muted-foreground tabular-nums">
                    {appointment.startTime} - {appointment.endTime}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-foreground">
                    {getTypeText(appointment.type)}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(appointment.status)}`}
                  >
                    {getStatusIcon(appointment.status)}
                    <span className="me-1">
                      {getStatusText(appointment.status)}
                    </span>
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center text-sm text-foreground">
                    <MapPinIcon className="h-4 w-4 text-muted-foreground me-1" />
                    {appointment.location}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                  <div className="flex space-x-2 space-x-reverse">
                    <button
                      onClick={() => onViewAppointment(appointment)}
                      className="text-primary hover:text-primary/80 transition-colors"
                      title="عرض التفاصيل"
                    >
                      <EyeIcon className="h-5 w-5" />
                    </button>
                    {appointment.status === "pending" && (
                      <button
                        onClick={() =>
                          onUpdateStatus(appointment.id, "confirmed")
                        }
                        className="text-success hover:text-success/80 transition-colors"
                      >
                        تأكيد
                      </button>
                    )}
                    {appointment.status === "confirmed" && (
                      <button
                        onClick={() =>
                          onUpdateStatus(appointment.id, "completed")
                        }
                        className="text-primary hover:text-primary/80 transition-colors"
                      >
                        إكمال
                      </button>
                    )}
                    {(appointment.status === "pending" ||
                      appointment.status === "confirmed") && (
                      <button
                        onClick={() =>
                          onUpdateStatus(appointment.id, "cancelled")
                        }
                        className="text-destructive hover:text-destructive/80 transition-colors"
                      >
                        إلغاء
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {appointments.length === 0 && (
        <div className="text-center py-12">
          <CalendarDaysIcon className="mx-auto h-12 w-12 text-muted-foreground/60" />
          <h3 className="mt-2 text-sm font-medium text-foreground">
            لا توجد مواعيد
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            لم يتم العثور على مواعيد تطابق المعايير المحددة.
          </p>
        </div>
      )}
    </div>
  );
};
