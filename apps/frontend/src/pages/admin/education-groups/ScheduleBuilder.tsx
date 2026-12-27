import React from "react";
import { Calendar, Plus, Trash2 } from "lucide-react";
import type { EducationGroup } from "./types";

export interface ScheduleBuilderProps {
  editingGroup: Partial<EducationGroup>;
  setEditingGroup: React.Dispatch<React.SetStateAction<Partial<EducationGroup> | null>>;
  weekDays: { id: string; label: string }[];
  isEn: boolean;
}

export function ScheduleBuilder({
  editingGroup,
  setEditingGroup,
  weekDays,
  isEn,
}: ScheduleBuilderProps) {
  return (
              <div className="space-y-3 pt-3 border-t border-border/80">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-foreground flex items-center gap-1.5 text-xs">
                    <Calendar className="w-4 h-4 text-primary" />
                    <span>{isEn ? "Weekly Schedule Slots (Multi-day & Multi-timing)" : "مواعيد وتوقيتات المجموعة (أكثر من يوم وتوقيت أسبوعياً)"} *</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = editingGroup.scheduleSlots || [];
                      const next = [...cur, { dayOfWeek: "MONDAY", startTime: "17:00", endTime: "18:30", room: "" }];
                      setEditingGroup({
                        ...editingGroup,
                        scheduleSlots: next,
                        scheduleDays: [...new Set(next.map((s) => s.dayOfWeek))],
                        startTime: next[0]?.startTime || "17:00",
                        endTime: next[0]?.endTime || "18:30",
                      });
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? "Add Day & Time" : "إضافة موعد آخر"}</span>
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-muted-foreground">{isEn ? "Presets:" : "نماذج سريعة:"}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const slots = [
                        { dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" },
                        { dayOfWeek: "TUESDAY", startTime: "17:00", endTime: "18:30", room: "" },
                      ];
                      setEditingGroup({
                        ...editingGroup,
                        scheduleSlots: slots,
                        scheduleDays: ["SATURDAY", "TUESDAY"],
                        startTime: "17:00",
                        endTime: "18:30",
                      });
                    }}
                    className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-muted hover:bg-muted/80 text-foreground border border-border"
                  >
                    {isEn ? "Sat & Tue (17:00)" : "سبت وثلاثاء (17:00)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const slots = [
                        { dayOfWeek: "SUNDAY", startTime: "18:00", endTime: "19:30", room: "" },
                        { dayOfWeek: "WEDNESDAY", startTime: "18:00", endTime: "19:30", room: "" },
                      ];
                      setEditingGroup({
                        ...editingGroup,
                        scheduleSlots: slots,
                        scheduleDays: ["SUNDAY", "WEDNESDAY"],
                        startTime: "18:00",
                        endTime: "19:30",
                      });
                    }}
                    className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-muted hover:bg-muted/80 text-foreground border border-border"
                  >
                    {isEn ? "Sun & Wed (18:00)" : "أحد وأربعاء (18:00)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const slots = [
                        { dayOfWeek: "FRIDAY", startTime: "14:00", endTime: "16:00", room: "" },
                        { dayOfWeek: "SATURDAY", startTime: "11:00", endTime: "13:00", room: "" },
                      ];
                      setEditingGroup({
                        ...editingGroup,
                        scheduleSlots: slots,
                        scheduleDays: ["FRIDAY", "SATURDAY"],
                        startTime: "14:00",
                        endTime: "16:00",
                      });
                    }}
                    className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-muted hover:bg-muted/80 text-foreground border border-border"
                  >
                    {isEn ? "Fri & Sat Weekend (Different Times)" : "جمعة وسبت (توقيتات مختلفة)"}
                  </button>
                </div>

                {/* Slots Rows */}
                <div className="space-y-2">
                  {(editingGroup.scheduleSlots && editingGroup.scheduleSlots.length > 0
                    ? editingGroup.scheduleSlots
                    : [
                        { dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" },
                        { dayOfWeek: "TUESDAY", startTime: "17:00", endTime: "18:30", room: "" },
                      ]
                  ).map((slot, sIdx, allSlots) => (
                    <div
                      key={sIdx}
                      className="p-2.5 rounded-xl bg-muted/30 border border-border/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                    >
                      {/* Day Select */}
                      <div className="w-full sm:w-36">
                        <select
                          value={slot.dayOfWeek}
                          onChange={(e) => {
                            const updated = allSlots.map((s, i) =>
                              i === sIdx ? { ...s, dayOfWeek: e.target.value } : s
                            );
                            setEditingGroup({
                              ...editingGroup,
                              scheduleSlots: updated,
                              scheduleDays: [...new Set(updated.map((s) => s.dayOfWeek))],
                            });
                          }}
                          className="w-full bg-background border border-input rounded-lg px-2 py-1.5 text-xs text-foreground focus:ring-1 focus:ring-primary font-semibold"
                        >
                          {weekDays.map((wd) => (
                            <option key={wd.id} value={wd.id}>
                              {wd.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Start Time */}
                      <div className="flex items-center gap-1 flex-1">
                        <span className="text-[10px] text-muted-foreground shrink-0">{isEn ? "From:" : "من:"}</span>
                        <input
                          type="time"
                          value={slot.startTime}
                          onChange={(e) => {
                            const updated = allSlots.map((s, i) =>
                              i === sIdx ? { ...s, startTime: e.target.value } : s
                            );
                            setEditingGroup({
                              ...editingGroup,
                              scheduleSlots: updated,
                              startTime: updated[0]?.startTime || "17:00",
                            });
                          }}
                          className="w-full bg-background border border-input rounded-lg px-2 py-1 text-xs text-foreground font-mono focus:ring-1 focus:ring-primary"
                        />
                      </div>

                      {/* End Time */}
                      <div className="flex items-center gap-1 flex-1">
                        <span className="text-[10px] text-muted-foreground shrink-0">{isEn ? "To:" : "إلى:"}</span>
                        <input
                          type="time"
                          value={slot.endTime}
                          onChange={(e) => {
                            const updated = allSlots.map((s, i) =>
                              i === sIdx ? { ...s, endTime: e.target.value } : s
                            );
                            setEditingGroup({
                              ...editingGroup,
                              scheduleSlots: updated,
                              endTime: updated[0]?.endTime || "18:30",
                            });
                          }}
                          className="w-full bg-background border border-input rounded-lg px-2 py-1 text-xs text-foreground font-mono focus:ring-1 focus:ring-primary"
                        />
                      </div>

                      {/* Delete Slot */}
                      {allSlots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = allSlots.filter((_, i) => i !== sIdx);
                            setEditingGroup({
                              ...editingGroup,
                              scheduleSlots: updated,
                              scheduleDays: [...new Set(updated.map((s) => s.dayOfWeek))],
                              startTime: updated[0]?.startTime || "17:00",
                              endTime: updated[0]?.endTime || "18:30",
                            });
                          }}
                          className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-muted self-end sm:self-center"
                          title={isEn ? "Remove slot" : "حذف الموعد"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
  );
}
