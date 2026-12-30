import React, { useId, useRef } from "react";
import { Loader2 } from "lucide-react";
import type { DemoDayEvent } from "./types";
import { EducationSegments } from "../education-management/EducationSegments";
import { FormSheet } from "../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
import { resolveEventType } from "./helpers";
import { DEMO_DAY_PRESETS, useDemoDayForm } from "./forms/useDemoDayForm";
import { DemoDayExtraSections } from "./forms/DemoDayExtraSections";

interface DemoDayModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<DemoDayEvent>) => Promise<void>;
  event: DemoDayEvent | null;
  subjects: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  isEn?: boolean;
}

export function DemoDayModal({
  isOpen,
  onClose,
  onSave,
  event,
  subjects,
  teachers,
  isEn = false,
}: DemoDayModalProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const scheduledId = `${uid}-scheduled`;
  const durationId = `${uid}-duration`;
  const capacityId = `${uid}-capacity`;
  const meetingLinkId = `${uid}-meeting-link`;
  const branchSelectId = `${uid}-branch`;
  const classroomSelectId = `${uid}-classroom`;
  const roomId = `${uid}-room`;
  const mapsId = `${uid}-maps`;
  const statusId = `${uid}-status`;

  const titleRef = useRef<HTMLInputElement>(null);
  const scheduledRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);

  const df = useDemoDayForm({ isOpen, event, isEn, onSave, onClose });

  if (!isOpen) return null;

  const isEdit = Boolean(event);

  const handleSave = async () => {
    const invalid = await df.submit();
    if (invalid === "title") focusAndScroll(titleRef.current);
    else if (invalid === "scheduledAt") focusAndScroll(scheduledRef.current);
    else if (invalid === "price") focusAndScroll(priceRef.current);
  };

  const noticeText =
    df.changeNotice === "cancelled"
      ? isEn
        ? "Cancelling will send a WhatsApp message to registered attendees."
        : "إلغاء الفعالية سيبعث رسالة واتساب للمسجلين."
      : df.changeNotice === "changed"
        ? isEn
          ? "Changing the time or place will send a WhatsApp message to registered attendees."
          : "تغيير الموعد أو المكان سيبعث رسالة واتساب للمسجلين."
        : null;

  const footer = (
    <div className="space-y-2">
      {noticeText ? (
        <p role="status" className="text-xs text-warning">
          {noticeText}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
          {isEn ? "Cancel" : "إلغاء"}
        </button>
        <button type="button" onClick={handleSave} disabled={df.saving} className={BTN_PRIMARY_CLS}>
          {df.saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          <span>
            {df.saving
              ? isEn ? "Saving..." : "جارٍ الحفظ..."
              : isEn ? "Save" : "حفظ"}
          </span>
        </button>
      </div>
    </div>
  );

  const modalTitle = isEdit
    ? isEn ? "Edit Demo Day" : "تعديل ديمو داي"
    : isEn ? "Add Demo Day" : "إضافة ديمو داي";

  return (
    <FormSheet title={modalTitle} onClose={onClose} footer={footer} isEn={isEn}>
      <div key={event?.id || "new"} className="space-y-3.5">
        {df.formError ? (
          <p role="alert" className={ERROR_CLS}>
            {df.formError}
          </p>
        ) : null}

        {!isEdit ? (
          <div className="space-y-1">
            <span className={LABEL_CLS}>{isEn ? "Presets" : "قوالب جاهزة"}</span>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_DAY_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => df.applyPreset(preset)}
                  className="inline-flex min-h-10 items-center rounded-lg border border-border/70 bg-muted/40 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97] sm:min-h-8"
                >
                  {isEn ? preset.labelEn : preset.labelAr}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor={titleId} className={LABEL_CLS}>
            {isEn ? "Title" : "العنوان"} *
          </label>
          <input
            ref={titleRef}
            id={titleId}
            type="text"
            value={df.title}
            onChange={(e) => {
              df.setTitle(e.target.value);
              if (df.errors.title) df.setErrors((p) => ({ ...p, title: undefined }));
            }}
            className={FIELD_CLS}
          />
          {df.errors.title ? <p role="alert" className={ERROR_CLS}>{df.errors.title}</p> : null}
        </div>

        <div className="space-y-1">
          <label htmlFor={scheduledId} className={LABEL_CLS}>
            {isEn ? "Date & time" : "التاريخ والوقت"} *
          </label>
          <input
            ref={scheduledRef}
            id={scheduledId}
            type="datetime-local"
            value={df.scheduledAt}
            onChange={(e) => {
              df.setScheduledAt(e.target.value);
              if (df.errors.scheduledAt) df.setErrors((p) => ({ ...p, scheduledAt: undefined }));
            }}
            className={`${FIELD_CLS} font-mono tabular-nums`}
          />
          {df.errors.scheduledAt ? <p role="alert" className={ERROR_CLS}>{df.errors.scheduledAt}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={durationId} className={LABEL_CLS}>
              {isEn ? "Minutes" : "المدة (دقيقة)"}
            </label>
            <input
              id={durationId}
              type="number"
              min={15}
              max={300}
              value={df.durationMinutes}
              onChange={(e) => df.setDurationMinutes(Number(e.target.value))}
              className={`${FIELD_CLS} font-mono tabular-nums`}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={capacityId} className={LABEL_CLS}>
              {isEn ? "Seats" : "المقاعد"}
            </label>
            <input
              id={capacityId}
              type="number"
              min={1}
              max={500}
              value={df.capacity}
              onChange={(e) => df.setCapacity(Number(e.target.value))}
              className={`${FIELD_CLS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div className="space-y-1">
          <span className={LABEL_CLS}>{isEn ? "Place" : "المكان"}</span>
          <EducationSegments<"ONLINE" | "OFFLINE">
            label={isEn ? "Place" : "المكان"}
            value={df.locationType}
            onChange={(next) => df.setLocationType(next)}
            options={[
              { value: "ONLINE", label: isEn ? "Online" : "أونلاين" },
              { value: "OFFLINE", label: isEn ? "At the center" : "في المركز" },
            ]}
          />
        </div>

        {df.locationType === "ONLINE" ? (
          <div className="space-y-1">
            <label htmlFor={meetingLinkId} className={LABEL_CLS}>
              {isEn ? "Meeting link" : "رابط اللقاء"}
            </label>
            <input id={meetingLinkId} type="url" dir="ltr" value={df.meetingLink} onChange={(e) => df.setMeetingLink(e.target.value)} placeholder="https://zoom.us/j/..." className={`${FIELD_CLS} font-mono`} />
          </div>
        ) : (
          <div className="space-y-3">
            <div className={`grid gap-2.5 ${df.availableClassrooms.length > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
              <div className="space-y-1">
                <label htmlFor={branchSelectId} className={LABEL_CLS}>
                  {isEn ? "Branch" : "الفرع"}
                </label>
                <select id={branchSelectId} value={df.branchId} onChange={(e) => df.handleBranchChange(e.target.value)} className={FIELD_CLS}>
                  <option value="">{isEn ? "-- Select --" : "-- اختر --"}</option>
                  {df.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}{b.city ? ` (${b.city})` : ""}</option>
                  ))}
                </select>
              </div>
              {df.availableClassrooms.length > 0 ? (
                <div className="space-y-1">
                  <label htmlFor={classroomSelectId} className={LABEL_CLS}>
                    {isEn ? "Classroom" : "القاعة"}
                  </label>
                  <select id={classroomSelectId} value={df.classroomId} onChange={(e) => df.handleClassroomChange(e.target.value)} className={FIELD_CLS}>
                    <option value="">{isEn ? "-- Select --" : "-- اختر --"}</option>
                    {df.availableClassrooms.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor={roomId} className={LABEL_CLS}>
                  {isEn ? "Room" : "اسم القاعة"}
                </label>
                <input id={roomId} type="text" value={df.room} onChange={(e) => df.setRoom(e.target.value)} className={FIELD_CLS} />
              </div>
              <div className="space-y-1">
                <label htmlFor={mapsId} className={LABEL_CLS}>
                  {isEn ? "Maps link" : "رابط الخريطة"}
                </label>
                <input id={mapsId} type="url" dir="ltr" value={df.googleMapsUrl} onChange={(e) => df.setGoogleMapsUrl(e.target.value)} className={`${FIELD_CLS} font-mono`} />
              </div>
            </div>
          </div>
        )}

        {isEdit ? (
          <div className="space-y-1">
            <label htmlFor={statusId} className={LABEL_CLS}>
              {isEn ? "Status" : "الحالة"}
            </label>
            <select
              id={statusId}
              value={df.status}
              onChange={(e) => df.setStatus(e.target.value as DemoDayEvent["status"])}
              className={FIELD_CLS}
            >
              <option value="SCHEDULED">{isEn ? "Scheduled" : "مجدولة"}</option>
              <option value="IN_PROGRESS">{isEn ? "In progress" : "جارية"}</option>
              <option value="COMPLETED">{isEn ? "Completed" : "مكتملة"}</option>
              <option value="CANCELLED">{isEn ? "Cancelled" : "ملغاة"}</option>
            </select>
          </div>
        ) : null}

        <DemoDayExtraSections
          isEn={isEn}
          isEdit={isEdit}
          eventType={df.eventType}
          onEventTypeChange={(next) => {
            df.setEventType(next);
            if (next !== "CAMP") df.setPrice("");
            if (df.errors.price) df.setErrors((p) => ({ ...p, price: undefined }));
          }}
          price={df.price}
          onPriceChange={(next) => {
            df.setPrice(next);
            if (df.errors.price) df.setErrors((p) => ({ ...p, price: undefined }));
          }}
          priceError={df.errors.price}
          priceRef={priceRef}
          hasEventTypeValue={resolveEventType(event?.eventType) !== "DEMO" || event?.price != null}
          subjects={subjects}
          teachers={teachers}
          subjectId={df.subjectId}
          onSubjectIdChange={df.setSubjectId}
          teacherId={df.teacherId}
          onTeacherIdChange={df.setTeacherId}
          hasSubjectOrTeacher={Boolean(event?.subjectId || event?.teacherId)}
          description={df.description}
          onDescriptionChange={df.setDescription}
          hasDescription={Boolean(event?.description)}
          notes={df.notes}
          onNotesChange={df.setNotes}
          hasNotes={Boolean(event?.notes)}
        />
      </div>
    </FormSheet>
  );
}
