import React from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { NewAppointmentPayload, TimeSlot } from "./types";
import { DateInput } from '../../../components/ui/DateInput';

interface CreateAppointmentModalProps {
  isOpen: boolean;
  newAppointment: NewAppointmentPayload;
  availableSlots: TimeSlot[];
  onAppointmentChange: (appointment: NewAppointmentPayload) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export const CreateAppointmentModal: React.FC<CreateAppointmentModalProps> = ({
  isOpen,
  newAppointment,
  availableSlots,
  onAppointmentChange,
  onSubmit,
  onClose,
}) => {
  if (!isOpen) return null;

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
        <div className="inline-block align-bottom bg-card rounded-lg text-right overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-2xl sm:w-full border border-border/70">
          <div className="bg-card px-4 pt-5 pb-4 sm:p-6 sm:pb-4 max-h-[80vh] overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg leading-6 font-medium text-foreground">
                موعد جديد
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
                <label className="block text-sm font-medium text-foreground mb-2">
                  اسم العميل *
                </label>
                <input
                  type="text"
                  value={newAppointment.customerName}
                  onChange={(e) =>
                    onAppointmentChange({
                      ...newAppointment,
                      customerName: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="اسم العميل"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    البريد الإلكتروني
                  </label>
                  <input
                    type="email"
                    value={newAppointment.customerEmail}
                    onChange={(e) =>
                      onAppointmentChange({
                        ...newAppointment,
                        customerEmail: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="email@example.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    رقم الهاتف
                  </label>
                  <input
                    type="tel"
                    value={newAppointment.customerPhone}
                    onChange={(e) =>
                      onAppointmentChange({
                        ...newAppointment,
                        customerPhone: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="01234567890"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  العنوان *
                </label>
                <input
                  type="text"
                  value={newAppointment.title}
                  onChange={(e) =>
                    onAppointmentChange({
                      ...newAppointment,
                      title: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="عنوان الموعد"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  الوصف
                </label>
                <textarea
                  value={newAppointment.description}
                  onChange={(e) =>
                    onAppointmentChange({
                      ...newAppointment,
                      description: e.target.value,
                    })
                  }
                  rows={3}
                  className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                  placeholder="وصف الموعد"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    التاريخ *
                  </label>
                  <DateInput
                    value={newAppointment.appointmentDate}
                    onChange={(e) =>
                      onAppointmentChange({
                        ...newAppointment,
                        appointmentDate: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    الوقت *
                  </label>
                  {availableSlots.length > 0 ? (
                    <select
                      value={newAppointment.startTime}
                      onChange={(e) =>
                        onAppointmentChange({
                          ...newAppointment,
                          startTime: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      style={{ colorScheme: "light" }}
                      required
                    >
                      <option value="">اختر الوقت</option>
                      {availableSlots.map((slot, index) => (
                        <option
                          key={index}
                          value={slot.startTime}
                          disabled={!slot.available}
                          className="bg-card text-card-foreground"
                        >
                          {slot.startTime}{" "}
                          {slot.endTime ? `- ${slot.endTime}` : ""} (
                          {slot.duration} دقيقة)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="time"
                      value={newAppointment.startTime}
                      onChange={(e) =>
                        onAppointmentChange({
                          ...newAppointment,
                          startTime: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      required
                    />
                  )}
                  {newAppointment.appointmentDate &&
                    availableSlots.length === 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        أدخل الوقت يدوياً أو انتظر تحميل الأوقات المتاحة
                      </p>
                    )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    الموظف *
                  </label>
                  <input
                    type="text"
                    value={newAppointment.staffId}
                    onChange={(e) =>
                      onAppointmentChange({
                        ...newAppointment,
                        staffId: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="معرف الموظف (مثال: user-id)"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    اسم الموظف
                  </label>
                  <input
                    type="text"
                    value={newAppointment.staffName}
                    onChange={(e) =>
                      onAppointmentChange({
                        ...newAppointment,
                        staffName: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="اسم الموظف"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    النوع
                  </label>
                  <select
                    value={newAppointment.type}
                    onChange={(e) =>
                      onAppointmentChange({
                        ...newAppointment,
                        type: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    style={{ colorScheme: "light" }}
                  >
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
                    المكان
                  </label>
                  <input
                    type="text"
                    value={newAppointment.location}
                    onChange={(e) =>
                      onAppointmentChange({
                        ...newAppointment,
                        location: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="المكان"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  رابط الاجتماع (اختياري)
                </label>
                <input
                  type="url"
                  value={newAppointment.meetingLink}
                  onChange={(e) =>
                    onAppointmentChange({
                      ...newAppointment,
                      meetingLink: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="https://..."
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  ملاحظات (اختياري)
                </label>
                <textarea
                  value={newAppointment.notes}
                  onChange={(e) =>
                    onAppointmentChange({
                      ...newAppointment,
                      notes: e.target.value,
                    })
                  }
                  rows={3}
                  className="w-full px-3 py-2 border border-input rounded-md bg-card text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                  placeholder="ملاحظات إضافية"
                />
              </div>
            </div>
          </div>
          <div className="bg-muted/30 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse gap-2">
            <button
              onClick={onSubmit}
              className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-primary text-base font-medium text-primary-foreground hover:bg-primary/90 sm:me-3 sm:w-auto sm:text-sm transition-colors"
            >
              حجز الموعد
            </button>
            <button
              onClick={onClose}
              className="mt-3 w-full inline-flex justify-center rounded-md border border-border shadow-sm px-4 py-2 bg-card text-base font-medium text-foreground hover:bg-muted/50 sm:mt-0 sm:me-3 sm:w-auto sm:text-sm transition-colors"
            >
              إلغاء
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
