import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, RefreshCw } from "lucide-react";
import { api as educationApi, getAuthHeaders } from "./education-management/api";
import { EducationPageHeader } from "./education-management/EducationPageHeader";
import { EducationStatStrip } from "./education-management/EducationStatStrip";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "./education-management/EducationFilterBar";

const api = (path: string, params: Record<string, string> = {}) => {
  const url = new URL(educationApi(path));
  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });
  return url.toString();
};

interface BusyBlock {
  startTime: string;
  endTime: string;
  start: number;
  end: number;
  groups: string[];
  teacherName?: string | null;
}

interface RoomSlot {
  startTime: string;
  endTime: string;
  minutes: number;
}

interface AvailabilityRoom {
  id: string;
  name: string;
  type?: string | null;
  capacity: number;
  isActive: boolean;
  groupsCount: number;
  busy: BusyBlock[];
  free: RoomSlot[];
  busyMinutes: number;
  freeMinutes: number;
  utilization: number | null;
  firstFree: string | null;
}

interface AvailabilityBranch {
  id: string;
  name: string;
  city?: string | null;
  rooms: AvailabilityRoom[];
}

interface AvailabilityPayload {
  date: string;
  dayLabel: string;
  window: { from: string; to: string };
  summary: {
    rooms: number;
    fullyFree: number;
    fullyBooked: number;
    freeMinutesTotal: number;
  };
  branches: AvailabilityBranch[];
}

const toMinutes = (hhmm: string) => {
  const parts = String(hhmm || "0:0").split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

const hoursLabel = (minutes: number, isEn: boolean) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hUnit = isEn ? "h" : "س";
  const mUnit = isEn ? "m" : "د";
  if (!hours) return `${rest}${mUnit}`;
  return rest ? `${hours}${hUnit} ${rest}${mUnit}` : `${hours}${hUnit}`;
};

const todayInput = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export const EducationRoomsAvailabilityPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const defaultDate = todayInput();
  const [date, setDate] = useState(defaultDate);
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("22:00");
  const [branchId, setBranchId] = useState("");
  const [allBranches, setAllBranches] = useState<{ id: string; name: string }[]>([]);
  const [payload, setPayload] = useState<AvailabilityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        api("groups/rooms/availability", { date, from, to, branchId }),
        { headers: getAuthHeaders() }
      );
      const data = await res.json();
      if (!data?.success) {
        setError(data?.error || (isEn ? "Failed to load availability" : "تعذّر تحميل المواعيد المتاحة"));
        return;
      }
      const nextPayload = data.data as AvailabilityPayload;
      setPayload(nextPayload);
      if (!branchId) {
        setAllBranches((nextPayload.branches || []).map((b) => ({ id: b.id, name: b.name })));
      }
    } catch (err: any) {
      setError(err?.message || (isEn ? "Failed to load availability" : "تعذّر تحميل المواعيد المتاحة"));
    } finally {
      setLoading(false);
    }
  }, [date, from, to, branchId, isEn]);

  useEffect(() => {
    load();
  }, [load]);

  const windowFrom = payload ? toMinutes(payload.window.from) : toMinutes(from);
  const windowTo = payload ? toMinutes(payload.window.to) : toMinutes(to);
  const windowMinutes = Math.max(1, windowTo - windowFrom);

  const branches = payload?.branches || [];
  const activeFilterCount =
    (date !== todayInput() ? 1 : 0) +
    (from !== "08:00" ? 1 : 0) +
    (to !== "22:00" ? 1 : 0) +
    (branchId ? 1 : 0);

  const resetFilters = () => {
    setDate(todayInput());
    setFrom("08:00");
    setTo("22:00");
    setBranchId("");
  };

  return (
    <div className="h-full min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden font-sans" dir={isEn ? "ltr" : "rtl"}>
      <div className="mx-auto w-full max-w-[1400px] space-y-4 px-3 py-4 pb-24 sm:px-6 sm:py-6 sm:pb-12">
        <EducationPageHeader
          title={isEn ? "Room availability" : "المواعيد المتاحة في القاعات"}
          actions={
            <>
              <Link
                to="/admin/education/rooms"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-9"
              >
                <ArrowRight className="h-4 w-4 ltr:rotate-180 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                {isEn ? "Live board" : "القاعات الآن"}
              </Link>
              <button
                type="button"
                onClick={load}
                disabled={loading}
                aria-label={isEn ? "Refresh" : "تحديث"}
                title={isEn ? "Refresh" : "تحديث"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 sm:h-9 sm:w-9"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </>
          }
        />

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          {payload ? (
            <EducationStatStrip
              items={[
                { key: "rooms", label: isEn ? "Rooms" : "القاعات", value: payload.summary.rooms },
                { key: "free", label: isEn ? "All free" : "فاضية", value: payload.summary.fullyFree, tone: "success" },
                { key: "booked", label: isEn ? "Booked" : "محجوزة", value: payload.summary.fullyBooked, tone: "warning" },
                {
                  key: "time",
                  label: isEn ? "Free time" : "وقت متاح",
                  value: Number((payload.summary.freeMinutesTotal / 60).toFixed(1)),
                  unit: isEn ? "h" : "ساعة",
                },
              ]}
            />
          ) : null}

          <div className={payload ? "border-t border-border/70" : undefined}>
            <EducationFilterBar
              activeCount={activeFilterCount}
              onReset={resetFilters}
              trailing={
                payload ? (
                  <span className="ms-auto text-xs text-muted-foreground">
                    {payload.dayLabel} ·{" "}
                    <span className="font-mono tabular-nums">
                      {payload.window.from}–{payload.window.to}
                    </span>
                  </span>
                ) : null
              }
            >
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label={isEn ? "Date" : "التاريخ"}
                className={`${EDUCATION_FILTER_FIELD} font-mono tabular-nums`}
              />
              <input
                type="time"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-label={isEn ? "From" : "من"}
                className={`${EDUCATION_FILTER_FIELD} font-mono tabular-nums`}
              />
              <input
                type="time"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label={isEn ? "To" : "إلى"}
                className={`${EDUCATION_FILTER_FIELD} font-mono tabular-nums`}
              />
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                aria-label={isEn ? "Branch" : "الفرع"}
                className={EDUCATION_FILTER_FIELD}
              >
                <option value="">{isEn ? "All branches" : "كل الفروع"}</option>
                {allBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </EducationFilterBar>
          </div>
        </div>

        {error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        {loading && !payload ? (
          <div className="rounded-xl border border-border/70 bg-card p-6 text-center text-xs text-muted-foreground">
            {isEn ? "Loading..." : "جارٍ التحميل..."}
          </div>
        ) : null}

        <div className="space-y-4">
          {branches.map((branch) => (
            <section key={branch.id} className="overflow-hidden rounded-xl border border-border/70 bg-card">
              <header className="flex items-center justify-between border-b border-border/70 px-3 py-2">
                <h2 className="text-xs font-semibold text-foreground">{branch.name}</h2>
                <span className="text-[11px] text-muted-foreground">
                  <span className="font-mono tabular-nums">{branch.rooms.length}</span> {isEn ? "rooms" : "قاعة"}
                </span>
              </header>
              {branch.rooms.length === 0 ? (
                <p className="p-3 text-xs text-muted-foreground">
                  {isEn ? "No rooms configured for this branch" : "لا توجد قاعات مسجّلة لهذا الفرع"}
                </p>
              ) : (
                <div className="divide-y divide-border/70">
                  {branch.rooms.map((room) => (
                    <div key={room.id} className="space-y-2 px-3 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-foreground">{room.name}</span>
                          {room.type ? (
                            <span className="rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {room.type}
                            </span>
                          ) : null}
                          {!room.isActive ? (
                            <span className="rounded border border-border/70 bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {isEn ? "Inactive" : "غير مفعّلة"}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                          <span>
                            {isEn ? "Busy" : "مشغول"}:{" "}
                            <span className="tabular-nums">{hoursLabel(room.busyMinutes, isEn)}</span>
                          </span>
                          <span className="text-success">
                            {isEn ? "Free" : "متاح"}:{" "}
                            <span className="tabular-nums">{hoursLabel(room.freeMinutes, isEn)}</span>
                          </span>
                          <span className="font-mono tabular-nums">
                            {room.utilization === null ? "…" : `${room.utilization}%`}
                          </span>
                        </div>
                      </div>

                      <div className="relative h-5 w-full overflow-hidden rounded bg-muted">
                        {room.busy.map((block, index) => {
                          const startOffset = ((Math.max(block.start, windowFrom) - windowFrom) / windowMinutes) * 100;
                          const width =
                            ((Math.min(block.end, windowTo) - Math.max(block.start, windowFrom)) / windowMinutes) * 100;
                          if (width <= 0) return null;
                          return (
                            <div
                              key={`${block.startTime}-${index}`}
                              title={`${block.startTime}–${block.endTime} · ${block.groups.join(" / ")}`}
                              className="absolute top-0 h-full bg-accent/70"
                              style={{ insetInlineStart: `${startOffset}%`, width: `${Math.max(width, 0.6)}%` }}
                            />
                          );
                        })}
                        <div className="absolute inset-0 flex items-center justify-between px-1 font-mono text-[9px] tabular-nums text-muted-foreground">
                          <span>{payload?.window.from}</span>
                          <span>{payload?.window.to}</span>
                        </div>
                      </div>

                      {room.free.length === 0 ? (
                        <p className="text-[11px] text-destructive">
                          {isEn ? "No free window in this range" : "لا يوجد وقت متاح في هذا النطاق"}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {room.free.map((slot) => (
                            <span
                              key={`${slot.startTime}-${slot.endTime}`}
                              className="rounded border border-success/20 bg-success/10 px-1.5 py-0.5 text-[10px] text-success"
                            >
                              <span className="font-mono tabular-nums">
                                {slot.startTime}–{slot.endTime}
                              </span>{" "}
                              ({hoursLabel(slot.minutes, isEn)})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};

export default EducationRoomsAvailabilityPage;
