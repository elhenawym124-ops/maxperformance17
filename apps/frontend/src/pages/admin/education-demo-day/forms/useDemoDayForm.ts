import { useEffect, useMemo, useRef, useState } from "react";
import type { DemoDayEvent, DemoDayEventType } from "../types";
import {
  educationBranchesService,
  type Classroom,
  type EducationBranch,
} from "../../../../services/educationBranchesService";
import { resolveEventType, toAsciiDigits } from "../helpers";
import { getDemoDayChangeNotice } from "./demoDayChangeNotice";

export const DEMO_DAY_PRESETS = [
  {
    id: "free-trial",
    labelAr: "يوم تجريبي مجاني",
    labelEn: "Free trial",
    titleAr: "ديمو داي — يوم تجريبي مجاني",
    titleEn: "Demo Day — Free Trial Session",
    descriptionAr: "تجربة عملية داخل القاعة: الطفل يبني أول مشروعه ويشوف النتيجة بنفسه.",
    descriptionEn: "Hands-on session: the child ships a first project and sees the result live.",
    durationMinutes: 45,
    capacity: 20,
    locationType: "OFFLINE" as const,
  },
  {
    id: "first-game",
    labelAr: "ورشة بناء أول لعبة",
    labelEn: "First game",
    titleAr: "ديمو داي — ورشة بناء أول لعبة",
    titleEn: "Demo Day — Build Your First Game",
    descriptionAr: "الطفل يبني أول لعبة بسيطة بنفسه ويشرحها في آخر الورشة.",
    descriptionEn: "The child builds a first simple game and presents it at the end of the session.",
    durationMinutes: 45,
    capacity: 15,
    locationType: "OFFLINE" as const,
  },
  {
    id: "online-zoom",
    labelAr: "أونلاين — زووم",
    labelEn: "Online",
    titleAr: "ديمو داي أونلاين — زووم",
    titleEn: "Online Demo Day — Zoom",
    descriptionAr: "نفس الورشة التجريبية أونلاين عبر زووم مع مدرب مباشر.",
    descriptionEn: "Same trial workshop online on Zoom with a live instructor.",
    durationMinutes: 45,
    capacity: 25,
    locationType: "ONLINE" as const,
  },
];

export type DemoDayFieldErrorKey = "title" | "scheduledAt" | "price";

export interface DemoDayFieldErrors {
  title?: string;
  scheduledAt?: string;
  price?: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function formatLocalDateTime(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export interface UseDemoDayFormArgs {
  isOpen: boolean;
  event: DemoDayEvent | null;
  isEn: boolean;
  onSave: (data: Partial<DemoDayEvent>) => Promise<void>;
  onClose: () => void;
}

export function useDemoDayForm({ isOpen, event, isEn, onSave, onClose }: UseDemoDayFormArgs) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [locationType, setLocationType] = useState<"ONLINE" | "OFFLINE">("ONLINE");
  const [eventType, setEventType] = useState<DemoDayEventType>("DEMO");
  const [price, setPrice] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
  const [branchId, setBranchId] = useState("");
  const [classroomId, setClassroomId] = useState("");
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [room, setRoom] = useState("");
  const [capacity, setCapacity] = useState(20);
  const [status, setStatus] = useState<"SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED">("SCHEDULED");
  const [notes, setNotes] = useState("");
  const [branches, setBranches] = useState<EducationBranch[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errors, setErrors] = useState<DemoDayFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    educationBranchesService
      .getBranches()
      .then((res) => {
        if (alive) setBranches(res.data || []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (event) {
      setTitle(event.title || "");
      setDescription(event.description || "");
      setSubjectId(event.subjectId || "");
      setTeacherId(event.teacherId || "");
      if (event.scheduledAt) {
        const d = new Date(event.scheduledAt);
        setScheduledAt(Number.isNaN(d.getTime()) ? "" : formatLocalDateTime(d));
      } else {
        setScheduledAt("");
      }
      setDurationMinutes(event.durationMinutes || 60);
      setLocationType(event.locationType || "ONLINE");
      const resolvedType = resolveEventType(event.eventType);
      setEventType(resolvedType);
      setPrice(resolvedType === "CAMP" && event.price != null ? String(event.price) : "");
      setMeetingLink(event.meetingLink || "");
      setBranchId(event.branchId || "");
      setClassroomId(event.classroomId || "");
      setGoogleMapsUrl(event.googleMapsUrl || event.branchGoogleMapsUrl || "");
      setRoom(event.room || "");
      setCapacity(event.capacity || 20);
      setStatus(event.status || "SCHEDULED");
      setNotes(event.notes || "");
    } else {
      const now = new Date();
      now.setDate(now.getDate() + 3);
      now.setHours(17, 0, 0, 0);
      setTitle("");
      setDescription("");
      setSubjectId("");
      setTeacherId("");
      setScheduledAt(formatLocalDateTime(now));
      setDurationMinutes(60);
      setLocationType("ONLINE");
      setEventType("DEMO");
      setPrice("");
      setMeetingLink("");
      setBranchId("");
      setClassroomId("");
      setGoogleMapsUrl("");
      setRoom("");
      setCapacity(20);
      setStatus("SCHEDULED");
      setNotes("");
    }
    setErrors({});
    setFormError(null);
  }, [event, isOpen]);

  const selectedBranch = branches.find((b) => b.id === branchId);
  const availableClassrooms: Classroom[] = selectedBranch?.classrooms || [];

  const handleBranchChange = (newBranchId: string) => {
    setBranchId(newBranchId);
    setClassroomId("");
    const branch = branches.find((b) => b.id === newBranchId);
    if (!branch) return;
    if (branch.googleMapsUrl) setGoogleMapsUrl(branch.googleMapsUrl);
    if (branch.classrooms && branch.classrooms.length === 1) {
      const single = branch.classrooms[0];
      setClassroomId(single.id);
      setRoom(single.name);
      if (single.capacity) setCapacity(single.capacity);
    } else if (!room) {
      setRoom(branch.name);
    }
  };

  const handleClassroomChange = (newClassroomId: string) => {
    setClassroomId(newClassroomId);
    const roomObj = availableClassrooms.find((c) => c.id === newClassroomId);
    if (!roomObj) return;
    setRoom(roomObj.name);
    if (roomObj.capacity) setCapacity(roomObj.capacity);
  };

  const applyPreset = (preset: (typeof DEMO_DAY_PRESETS)[number]) => {
    setTitle(isEn ? preset.titleEn : preset.titleAr);
    setDescription(isEn ? preset.descriptionEn : preset.descriptionAr);
    setDurationMinutes(preset.durationMinutes);
    setCapacity(preset.capacity);
    setLocationType(preset.locationType);
    setEventType("DEMO");
    setPrice("");
    setErrors({});
    setFormError(null);
  };

  const changeNotice = useMemo(
    () =>
      getDemoDayChangeNotice({
        event,
        branches,
        scheduledAt,
        durationMinutes,
        locationType,
        meetingLink,
        branchId,
        classroomId,
        room,
        status,
      }),
    [event, branches, scheduledAt, durationMinutes, locationType, meetingLink, branchId, classroomId, room, status],
  );

  const submit = async (): Promise<DemoDayFieldErrorKey | null> => {
    if (savingRef.current) return null;
    const nextErrors: DemoDayFieldErrors = {};
    if (!title.trim()) {
      nextErrors.title = isEn ? "Event title is required" : "عنوان الفعالية مطلوب";
    }
    if (!scheduledAt) {
      nextErrors.scheduledAt = isEn ? "Date and time are required" : "تاريخ ووقت الانعقاد مطلوبان";
    }
    let normalizedPrice: number | null = null;
    if (eventType === "CAMP") {
      const parsedPrice = Number(toAsciiDigits(price).trim());
      if (!price.trim() || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        nextErrors.price = isEn
          ? "Camp price is required and must be greater than 0"
          : "سعر الكامب مطلوب ويجب أن يكون أكبر من 0";
      } else {
        normalizedPrice = parsedPrice;
      }
    }
    if (nextErrors.title || nextErrors.scheduledAt || nextErrors.price) {
      setErrors(nextErrors);
      if (nextErrors.title) return "title";
      if (nextErrors.scheduledAt) return "scheduledAt";
      return "price";
    }

    savingRef.current = true;
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      await onSave({
        title: title.trim(),
        description: description.trim() || null,
        subjectId: subjectId || null,
        teacherId: teacherId || null,
        scheduledAt: new Date(scheduledAt).toISOString(),
        durationMinutes: Number(durationMinutes) || 60,
        locationType,
        eventType,
        price: normalizedPrice,
        meetingLink: locationType === "ONLINE" ? (meetingLink.trim() || null) : null,
        branchId: locationType === "OFFLINE" ? (branchId || null) : null,
        classroomId: locationType === "OFFLINE" ? (classroomId || null) : null,
        googleMapsUrl: locationType === "OFFLINE" ? (googleMapsUrl.trim() || null) : null,
        room: locationType === "OFFLINE" ? (room.trim() || null) : null,
        capacity: Number(capacity) || 20,
        status: event ? status : "SCHEDULED",
        notes: notes.trim() || null,
      });
      onClose();
      return null;
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : isEn ? "Failed to save Demo Day" : "فشل حفظ فعالية الديمو داي",
      );
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return {
    title, setTitle,
    description, setDescription,
    subjectId, setSubjectId,
    teacherId, setTeacherId,
    scheduledAt, setScheduledAt,
    durationMinutes, setDurationMinutes,
    locationType, setLocationType,
    eventType, setEventType,
    price, setPrice,
    meetingLink, setMeetingLink,
    branchId,
    classroomId,
    googleMapsUrl, setGoogleMapsUrl,
    room, setRoom,
    capacity, setCapacity,
    status, setStatus,
    notes, setNotes,
    branches,
    availableClassrooms,
    saving,
    errors, setErrors,
    formError,
    changeNotice,
    handleBranchChange,
    handleClassroomChange,
    applyPreset,
    submit,
  };
}
