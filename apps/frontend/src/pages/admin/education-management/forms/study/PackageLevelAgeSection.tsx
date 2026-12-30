import React from "react";
import { FormSection } from "../FormSection";
import { ERROR_CLS, FIELD_CLS, LABEL_CLS } from "../fieldStyles";

export interface PackageLevelAgeSectionProps {
  isEn: boolean;
  uid: string;
  defaultOpen: boolean;
  levelNumber: string;
  onLevelNumberChange: (v: string) => void;
  durationMonths: string;
  onDurationMonthsChange: (v: string) => void;
  ageFrom: string;
  onAgeFromChange: (v: string) => void;
  ageTo: string;
  onAgeToChange: (v: string) => void;
  ageToRef: React.RefObject<HTMLInputElement>;
  ageToError?: string;
}

export const PackageLevelAgeSection: React.FC<PackageLevelAgeSectionProps> = ({
  isEn,
  uid,
  defaultOpen,
  levelNumber,
  onLevelNumberChange,
  durationMonths,
  onDurationMonthsChange,
  ageFrom,
  onAgeFromChange,
  ageTo,
  onAgeToChange,
  ageToRef,
  ageToError,
}) => {
  return (
    <FormSection label={isEn ? "Level & age" : "المستوى والسن"} defaultOpen={defaultOpen}>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor={`${uid}-level`} className={LABEL_CLS}>
            {isEn ? "Level" : "المستوى"}
          </label>
          <input
            id={`${uid}-level`}
            type="number"
            min={1}
            max={30}
            dir="ltr"
            className={`${FIELD_CLS} font-mono tabular-nums`}
            value={levelNumber}
            onChange={(e) => onLevelNumberChange(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${uid}-months`} className={LABEL_CLS}>
            {isEn ? "Months" : "المدة (شهور)"}
          </label>
          <input
            id={`${uid}-months`}
            type="number"
            min={1}
            max={24}
            dir="ltr"
            className={`${FIELD_CLS} font-mono tabular-nums`}
            value={durationMonths}
            onChange={(e) => onDurationMonthsChange(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${uid}-age-from`} className={LABEL_CLS}>
            {isEn ? "Age from" : "السن من"}
          </label>
          <input
            id={`${uid}-age-from`}
            type="number"
            min={3}
            max={99}
            dir="ltr"
            className={`${FIELD_CLS} font-mono tabular-nums`}
            value={ageFrom}
            onChange={(e) => onAgeFromChange(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${uid}-age-to`} className={LABEL_CLS}>
            {isEn ? "Age to" : "السن إلى"}
          </label>
          <input
            ref={ageToRef}
            id={`${uid}-age-to`}
            type="number"
            min={3}
            max={99}
            dir="ltr"
            className={`${FIELD_CLS} font-mono tabular-nums`}
            value={ageTo}
            onChange={(e) => onAgeToChange(e.target.value)}
          />
          {ageToError ? <p role="alert" className={ERROR_CLS}>{ageToError}</p> : null}
        </div>
      </div>
    </FormSection>
  );
};
