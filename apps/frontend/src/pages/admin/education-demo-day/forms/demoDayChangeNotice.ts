import type { DemoDayEvent } from "../types";
import type { EducationBranch } from "../../../../services/educationBranchesService";

export type DemoDayNoticeKind = "cancelled" | "changed" | null;

interface LocationInput {
  locationType?: "ONLINE" | "OFFLINE" | string | null;
  meetingLink?: string | null;
  branchName?: string | null;
  classroomName?: string | null;
  room?: string | null;
}

/** Matches apps/backend/services/educationNotificationService.js:buildDemoDayLocationLabel */
export function buildDemoDayLocationLabel(event: LocationInput | null | undefined): string {
  if (!event) return "";
  if (String(event.locationType || "").toUpperCase() === "ONLINE") {
    const link = String(event.meetingLink || "").trim();
    return link ? link : "أونلاين — يُرسل رابط الحضور قبل الموعد";
  }
  const roomLabel = String(event.classroomName || event.room || "").trim();
  const branchLabel = String(event.branchName || "").trim();
  if (branchLabel && roomLabel && roomLabel !== branchLabel) {
    return `${branchLabel} — ${roomLabel}`;
  }
  return branchLabel || roomLabel || "مقر المركز الرئيسي";
}

function resolveBranchAndRoom(
  branches: EducationBranch[],
  branchId?: string | null,
  classroomId?: string | null,
  room?: string | null,
  fallbackBranchName?: string | null,
): { branchName: string | null; classroomName: string | null } {
  const branch = branchId ? branches.find((b) => String(b.id) === String(branchId)) : undefined;
  const classroom =
    branch && classroomId
      ? (branch.classrooms || []).find((c) => String(c.id) === String(classroomId))
      : undefined;
  return {
    branchName: branch?.name || fallbackBranchName || null,
    classroomName: classroom?.name || room || null,
  };
}

export interface DemoDayChangeNoticeArgs {
  event: DemoDayEvent | null;
  branches: EducationBranch[];
  scheduledAt: string;
  durationMinutes: number;
  locationType: "ONLINE" | "OFFLINE";
  meetingLink: string;
  branchId: string;
  classroomId: string;
  room: string;
  status: string;
}

/**
 * Mirrors notifyDemoDayChangesToAttendees (educationDemoDayController.js) and
 * describeDemoDayChanges (educationNotificationService.js).
 */
export function getDemoDayChangeNotice(args: DemoDayChangeNoticeArgs): DemoDayNoticeKind {
  const { event, branches } = args;
  if (!event) return null;

  const registeredCount =
    typeof event.unmarkedCount === "number"
      ? event.unmarkedCount
      : Number(event.totalAttendees || 0);
  if (registeredCount <= 0) return null;

  const nextStart = args.scheduledAt ? new Date(args.scheduledAt).getTime() : NaN;
  const endMs = nextStart + (Number(args.durationMinutes) || 60) * 60000;
  if (!Number.isFinite(endMs) || endMs <= Date.now()) return null;

  if (
    String(args.status || "").toUpperCase() === "CANCELLED" &&
    String(event.status || "").toUpperCase() !== "CANCELLED"
  ) {
    return "cancelled";
  }

  const prevStart = event.scheduledAt ? new Date(event.scheduledAt).getTime() : NaN;
  // datetime-local inputs have minute precision, so compare whole minutes.
  const timeChanged =
    !Number.isFinite(prevStart) ||
    Math.floor(prevStart / 60000) !== Math.floor(nextStart / 60000);

  const prevInfo = resolveBranchAndRoom(
    branches,
    event.branchId,
    event.classroomId,
    event.room,
    event.branchName,
  );
  const nextInfo = resolveBranchAndRoom(
    branches,
    args.branchId,
    args.classroomId,
    args.room,
    null,
  );

  const prevLoc = buildDemoDayLocationLabel({
    locationType: event.locationType,
    meetingLink: event.meetingLink,
    branchName: prevInfo.branchName,
    classroomName: prevInfo.classroomName,
    room: event.room,
  });
  const nextLoc = buildDemoDayLocationLabel({
    locationType: args.locationType,
    meetingLink: args.meetingLink,
    branchName: nextInfo.branchName,
    classroomName: nextInfo.classroomName,
    room: args.room,
  });

  return timeChanged || prevLoc !== nextLoc ? "changed" : null;
}
