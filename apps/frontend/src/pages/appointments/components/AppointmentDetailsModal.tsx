import React from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { Appointment } from "./types";
import {
  getStatusColor,
  getStatusIcon,
  getStatusText,
  getTypeText,
} from "./helpers";

interface AppointmentDetailsModalProps {
  isOpen: boolean;
  appointment: Appointment | null;
  formatDate: (date: string) => string;
  onClose: () => void;
  onUpdateStatus: (id: string, status: string) => void;
}

export const AppointmentDetailsModal: React.FC<
  AppointmentDetailsModalProps
> = ({ isOpen, appointment, formatDate, onClose, onUpdateStatus }) => {
  if (!isOpen || !appointment) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto"
      aria-labelledby="modal-title"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
        <div
          className="fixed inset-0 bg-black/60 transition-opacity"
          onClick={onClose}
        />
        <span
          className="hidden sm:inline-block sm:align-middle sm:h-screen"
          aria-hidden="true"
        >
          &#8203;
        </span>
        <div className="inline-block align-bottom bg-card rounded-lg text-right overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-3xl sm:w-full border border-border/70">
          <div className="bg-card px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg leading-6 font-medium text-foreground">
                تفاصيل الموعد
              </h3>
              <button
                onClick={onClose}
                className="text-muted-foreground hover:text-foreground"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground">
                  العنوان
                </label>
                <p className="mt-1 text-sm text-foreground">
                  {appointment.title}
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground">
                  الوصف
                </label>
                <p className="mt-1 text-sm text-foreground">
                  {appointment.description}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    العميل
                  </label>
                  <p className="mt-1 text-sm text-foreground">
                    {appointment.customerName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {appointment.customerEmail}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {appointment.customerPhone}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    الموظف
                  </label>
                  <p className="mt-1 text-sm text-foreground">
                    {appointment.staffName}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    التاريخ
                  </label>
                  <p className="mt-1 text-sm text-foreground">
                    {formatDate(appointment.appointmentDate)}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    الوقت
                  </label>
                  <p className="mt-1 text-sm text-foreground tabular-nums">
                    {appointment.startTime} - {appointment.endTime}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    النوع
                  </label>
                  <p className="mt-1 text-sm text-foreground">
                    {getTypeText(appointment.type)}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    الحالة
                  </label>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(appointment.status)}`}
                  >
                    {getStatusIcon(appointment.status)}
                    <span className="me-1">
                      {getStatusText(appointment.status)}
                    </span>
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground">
                  المكان
                </label>
                <p className="mt-1 text-sm text-foreground">
                  {appointment.location}
                </p>
              </div>
              {appointment.meetingLink && (
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    رابط الاجتماع
                  </label>
                  <a
                    href={appointment.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 text-sm text-primary hover:underline"
                  >
                    {appointment.meetingLink}
                  </a>
                </div>
              )}
              {appointment.notes && (
                <div>
                  <label className="block text-sm font-medium text-foreground">
                    ملاحظات
                  </label>
                  <p className="mt-1 text-sm text-foreground">
                    {appointment.notes}
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="bg-muted/30 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse gap-2">
            {appointment.status === "pending" && (
              <button
                onClick={() => {
                  onUpdateStatus(appointment.id, "confirmed");
                  onClose();
                }}
                className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-success text-base font-medium text-success-foreground hover:bg-success/90 sm:me-3 sm:w-auto sm:text-sm transition-colors"
              >
                تأكيد الموعد
              </button>
            )}
            {appointment.status === "confirmed" && (
              <button
                onClick={() => {
                  onUpdateStatus(appointment.id, "completed");
                  onClose();
                }}
                className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-primary text-base font-medium text-primary-foreground hover:bg-primary/90 sm:me-3 sm:w-auto sm:text-sm transition-colors"
              >
                إكمال الموعد
              </button>
            )}
            {(appointment.status === "pending" ||
              appointment.status === "confirmed") && (
              <button
                onClick={() => {
                  onUpdateStatus(appointment.id, "cancelled");
                  onClose();
                }}
                className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-destructive text-base font-medium text-destructive-foreground hover:bg-destructive/90 sm:me-3 sm:w-auto sm:text-sm transition-colors"
              >
                إلغاء الموعد
              </button>
            )}
            <button
              onClick={onClose}
              className="mt-3 w-full inline-flex justify-center rounded-md border border-border shadow-sm px-4 py-2 bg-card text-base font-medium text-foreground hover:bg-muted/50 sm:mt-0 sm:me-3 sm:w-auto sm:text-sm transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
