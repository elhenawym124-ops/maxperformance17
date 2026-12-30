import React, { useId, useMemo } from "react";
import { EducationSegments } from "../../education-management/EducationSegments";
import {
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
} from "../../education-management/forms/fieldStyles";
import { buildCallbackChoices, utcToCairoLocalInput } from "../confirmation/time";

export interface CallbackTimeFieldsProps {
  isEn: boolean;
  localValue: string;
  onLocalValueChange: (value: string) => void;
  note: string;
  onNoteChange: (value: string) => void;
  timeError?: string | null;
  timeInputRef?: React.RefObject<HTMLInputElement>;
  disabled?: boolean;
}

export const CallbackTimeFields: React.FC<CallbackTimeFieldsProps> = ({
  isEn,
  localValue,
  onLocalValueChange,
  note,
  onNoteChange,
  timeError,
  timeInputRef,
  disabled = false,
}) => {
  const uid = useId();
  const timeId = `${uid}-time`;
  const noteId = `${uid}-note`;

  const choices = useMemo(() => buildCallbackChoices(new Date(), isEn), [isEn]);
  const segmentOptions = useMemo(
    () =>
      choices.map((choice) => ({
        value: utcToCairoLocalInput(choice.date),
        label: choice.label,
      })),
    [choices],
  );

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <span className={LABEL_CLS}>{isEn ? "Quick time" : "موعد سريع"}</span>
        <EducationSegments<string>
          label={isEn ? "Callback time choices" : "خيارات موعد المعاودة"}
          value={localValue}
          onChange={(val) => {
            if (!disabled) onLocalValueChange(val);
          }}
          options={segmentOptions}
        />
      </div>

      <div className="space-y-1">
        <label htmlFor={timeId} className={LABEL_CLS}>
          {isEn ? "Callback time (Cairo)" : "موعد المعاودة (بتوقيت القاهرة)"} *
        </label>
        <input
          ref={timeInputRef}
          id={timeId}
          type="datetime-local"
          value={localValue}
          disabled={disabled}
          onChange={(e) => onLocalValueChange(e.target.value)}
          className={`${FIELD_CLS} font-mono tabular-nums`}
        />
        {timeError ? (
          <p role="alert" className={ERROR_CLS}>
            {timeError}
          </p>
        ) : null}
      </div>

      <div className="space-y-1">
        <label htmlFor={noteId} className={LABEL_CLS}>
          {isEn ? "Note" : "ملاحظة"}
        </label>
        <textarea
          id={noteId}
          rows={2}
          value={note}
          disabled={disabled}
          onChange={(e) => onNoteChange(e.target.value)}
          className={TEXTAREA_CLS}
        />
      </div>
    </div>
  );
};
