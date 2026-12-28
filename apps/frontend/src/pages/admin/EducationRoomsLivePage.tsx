import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Building2,
  CalendarClock,
  Clock,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { api, getAuthHeaders } from "./education-management/api";
import { EducationPageHeader } from "./education-management/EducationPageHeader";
import { EducationStatStrip } from "./education-management/EducationStatStrip";

interface LiveSession {
  groupId: string;
  groupName: string;
  teacherName?: string | null;
  subjectName?: string | null;
  room?: string | null;
  members: number;
  capacity: number;
  startAt: string;
  endAt: string;
  startTime: string;
  endTime: string;
  dayLabel: string;
  sessionId?: string | null;
  topic?: string | null;
  status: string;
}

interface LiveRoom {
  id: string;
  name: string;
  type: string;
  capacity: number;
  isActive: boolean;
  groupsCount: number;
  isOccupied: boolean;
  current: LiveSession | null;
  next: LiveSession | null;
  fillPercent: number;
}

interface LiveBranch {
  id: string;
  name: string;
  city?: string | null;
  address?: string | null;
  rooms: LiveRoom[];
  occupiedCount: number;
  totalRooms: number;
}

interface UnassignedGroup {
  groupId: string;
  groupName: string;
  teacherName?: string | null;
  subjectName?: string | null;
  room?: string | null;
  members: number;
  capacity: number;
  current: LiveSession | null;
  next: LiveSession | null;
}

interface LiveRoomsPayload {
  generatedAt: string;
  at: string;
  serverNow: string;
  summary: {
    totalRooms: number;
    occupiedRooms: number;
    freeRooms: number;
    unassignedGroups: number;
  };
  branches: LiveBranch[];
  unassigned: UnassignedGroup[];
}

const roomTypeLabel = (type: string, isEn: boolean) => {
  switch (type) {
    case "LAB":
      return isEn ? "Lab" : "معمل";
    case "THEORY":
      return isEn ? "Classroom" : "قاعة نظري";
    case "ROBOTICS":
      return isEn ? "Robotics" : "روبوتكس";
    case "ONLINE":
      return isEn ? "Online" : "أونلاين";
    default:
      return type;
  }
};

const isToday = (iso?: string | null) => {
  if (!iso) return true;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return true;
  return d.toDateString() === new Date().toDateString();
};

const shortDate = (iso: string | null | undefined, isEn: boolean) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(isEn ? "en-GB" : "ar-EG", { day: "numeric", month: "short" });
};

const whenLabel = (session: LiveSession, isEn: boolean) => {
  const day = session.dayLabel || "";
  const date = isToday(session.startAt) ? "" : shortDate(session.startAt, isEn);
  return [day, date, session.startTime].filter(Boolean).join(" ");
};

const EducationRoomsLivePage: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [payload, setPayload] = useState<LiveRoomsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [branchFilter, setBranchFilter] = useState<string>("");
  const [allBranches, setAllBranches] = useState<{ id: string; name: string }[]>([]);
  const [clock, setClock] = useState(() => new Date());

  const load = useCallback(async () => {
    try {
      setError(null);
      const query = branchFilter ? `&branchId=${encodeURIComponent(branchFilter)}` : "";
      const res = await fetch(api(`groups/rooms/live?_=1${query}`), { headers: getAuthHeaders() });
      const data = await res.json();
      if (!data?.success) {
        setError(data?.error || (isEn ? "Failed to load rooms" : "تعذّر تحميل حالة القاعات"));
        return;
      }
      setPayload(data.data as LiveRoomsPayload);
      if (!branchFilter) {
        const list = (data.data?.branches || []).map((b: LiveBranch) => ({ id: b.id, name: b.name }));
        setAllBranches(list);
      }
    } catch (err: any) {
      setError(err?.message || (isEn ? "Failed to load rooms" : "تعذّر تحميل حالة القاعات"));
    } finally {
      setLoading(false);
    }
  }, [branchFilter, isEn]);

  useEffect(() => {
    setLoading(true);
    load();
    const refresh = setInterval(load, 60000);
    return () => clearInterval(refresh);
  }, [load]);

  useEffect(() => {
    const tick = setInterval(() => setClock(new Date()), 30000);
    return () => clearInterval(tick);
  }, []);

  const branches = payload?.branches || [];
  const unassigned = payload?.unassigned || [];

  const summary = useMemo(
    () =>
      payload?.summary || {
        totalRooms: 0,
        occupiedRooms: 0,
        freeRooms: 0,
        unassignedGroups: 0,
      },
    [payload]
  );

  const statusPill = (room: LiveRoom) => {
    if (!room.isActive) {
      return { text: isEn ? "Inactive" : "غير مفعّلة", cls: "border-border/70 bg-muted text-muted-foreground" };
    }
    return room.isOccupied
      ? { text: isEn ? "Busy" : "مشغولة الآن", cls: "border-warning/30 bg-warning/10 text-warning" }
      : { text: isEn ? "Free" : "متاحة", cls: "border-border/70 bg-muted/60 text-muted-foreground" };
  };

  const sessionLine = (session: LiveSession | null) => {
    if (!session) return null;
    return {
      group: session.groupName,
      teacher: session.teacherName || (isEn ? "No teacher" : "بدون مدرس"),
      time: `${session.startTime} - ${session.endTime}`,
      members: `${session.members}/${session.capacity}`,
    };
  };

  return (
    <div
      className="h-full min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="mx-auto w-full max-w-[1400px] space-y-4 px-3 py-4 pb-24 sm:px-6 sm:py-6 sm:pb-12">
        <EducationPageHeader
          tab="rooms-live"
          actions={
            <>
              <Link
                to="/admin/education/rooms/availability"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-9"
              >
                <CalendarClock className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                {isEn ? "Available times" : "المواعيد المتاحة"}
              </Link>
              <span className="hidden h-9 items-center gap-1 rounded-lg border border-border/70 px-2.5 font-mono text-xs tabular-nums text-muted-foreground sm:inline-flex">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {clock.toLocaleTimeString(isEn ? "en-US" : "ar-EG", { hour: "2-digit", minute: "2-digit" })}
              </span>
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                aria-label={isEn ? "Branch" : "الفرع"}
                className="h-10 max-w-36 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary sm:h-9 sm:max-w-44"
              >
                <option value="">{isEn ? "All branches" : "كل الفروع"}</option>
                {allBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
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
          <EducationStatStrip
            items={[
              { key: "total", label: isEn ? "Rooms" : "القاعات", value: summary.totalRooms },
              { key: "busy", label: isEn ? "Busy" : "مشغولة", value: summary.occupiedRooms, tone: "warning" },
              { key: "free", label: isEn ? "Free" : "متاحة", value: summary.freeRooms, tone: "success" },
              { key: "unassigned", label: isEn ? "No room" : "بدون قاعة", value: summary.unassignedGroups },
            ]}
          />
        </div>

        {error ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        {!loading && !error && branches.length === 0 ? (
          <div className="rounded-xl border border-border/70 bg-card px-4 py-8 text-center text-xs text-muted-foreground">
            {isEn ? "No branches or rooms yet" : "لا توجد فروع أو قاعات بعد"}
          </div>
        ) : null}

        {branches.map((branch) => (
          <section key={branch.id} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {branch.name}
                {branch.city ? (
                  <span className="text-[11px] font-normal text-muted-foreground">- {branch.city}</span>
                ) : null}
              </h2>
              <span className="text-[11px] text-muted-foreground">
                <span className="font-mono tabular-nums">
                  {branch.occupiedCount} / {branch.totalRooms}
                </span>{" "}
                {isEn ? "busy" : "مشغولة"}
              </span>
            </div>

            <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
              <table className="hidden w-full text-xs sm:table">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/40 text-[11px] text-muted-foreground">
                    <th className="px-3 py-2 text-start font-medium">{isEn ? "Room" : "القاعة"}</th>
                    <th className="px-3 py-2 text-start font-medium">{isEn ? "Status" : "الحالة"}</th>
                    <th className="px-3 py-2 text-start font-medium">{isEn ? "Current session" : "الحصة الحالية"}</th>
                    <th className="px-3 py-2 text-start font-medium">{isEn ? "Next session" : "الحصة القادمة"}</th>
                  </tr>
                </thead>
                <tbody>
                  {branch.rooms.map((room) => {
                    const pill = statusPill(room);
                    const current = sessionLine(room.current);
                    return (
                      <tr key={room.id} className="border-t border-border/70 align-top first:border-t-0">
                        <td className="px-3 py-2">
                          <div className="font-medium text-foreground">{room.name}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {roomTypeLabel(room.type, isEn)} · {isEn ? "capacity" : "سعة"}{" "}
                            <span className="font-mono tabular-nums">{room.capacity}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-medium ${pill.cls}`}>
                            {pill.text}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {current ? (
                            <>
                              <div className="font-medium text-foreground">{current.group}</div>
                              <div className="text-[11px] text-muted-foreground">
                                <span className="font-mono tabular-nums">{current.time}</span> · {current.teacher} ·{" "}
                                <span className="font-mono tabular-nums">{current.members}</span>
                              </div>
                            </>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {room.next ? (
                            <>
                              <div className="text-foreground">{whenLabel(room.next, isEn)}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {room.next.groupName}
                                {room.next.teacherName ? ` · ${room.next.teacherName}` : ""}
                              </div>
                            </>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="divide-y divide-border/70 sm:hidden">
                {branch.rooms.map((room) => {
                  const pill = statusPill(room);
                  const current = sessionLine(room.current);
                  return (
                    <div key={room.id} className="px-3 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-foreground">{room.name}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {roomTypeLabel(room.type, isEn)} · {isEn ? "capacity" : "سعة"}{" "}
                            <span className="font-mono tabular-nums">{room.capacity}</span>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium ${pill.cls}`}>
                          {pill.text}
                        </span>
                      </div>
                      {current ? (
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          <span className="font-medium text-foreground">{current.group}</span>
                          {" · "}
                          <span className="font-mono tabular-nums">{current.time}</span>
                          {" · "}
                          {current.teacher}
                          {" · "}
                          <span className="font-mono tabular-nums">{current.members}</span>
                        </div>
                      ) : null}
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {room.next ? (
                          <>
                            {isEn ? "Next: " : "الجاية: "}
                            <span className="text-foreground">{whenLabel(room.next, isEn)}</span>
                            {" · "}
                            {room.next.groupName}
                            {room.next.teacherName ? ` · ${room.next.teacherName}` : ""}
                          </>
                        ) : (
                          <>{isEn ? "No upcoming session" : "لا توجد حصة قادمة"}</>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ))}

        {unassigned.length > 0 ? (
          <section className="space-y-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <MapPin className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {isEn ? "Groups without an assigned room" : "مجموعات بدون قاعة محددة"}
            </h2>
            <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70 bg-card">
              {unassigned.map((group) => (
                <div
                  key={group.groupId}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-foreground">{group.groupName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {group.teacherName || (isEn ? "No teacher" : "بدون مدرس")}
                      {group.room ? ` · ${group.room}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span>
                      {group.current
                        ? `${isEn ? "Now" : "الآن"} ${group.current.startTime}-${group.current.endTime}`
                        : group.next
                        ? `${isEn ? "Next" : "الجاية"} ${whenLabel(group.next, isEn)}`
                        : isEn
                        ? "No schedule"
                        : "بدون جدول"}
                    </span>
                    <span className="font-mono tabular-nums">
                      {group.members}/{group.capacity}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
};

export default EducationRoomsLivePage;
