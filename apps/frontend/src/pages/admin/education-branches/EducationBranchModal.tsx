import { useRef } from "react";
import { Loader2 } from "lucide-react";
import type { EducationBranch } from "../../../services/educationBranchesService";
import { Switch } from "../../../components/ui/switch";
import { FormSheet } from "../education-management/forms/FormSheet";
import { FormSection } from "../education-management/forms/FormSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
import { useBranchForm, type BranchFieldErrors } from "./forms/useBranchForm";
import { BranchClassroomsSection } from "./forms/BranchClassroomsSection";

export interface EducationBranchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<EducationBranch>) => Promise<void>;
  branch: EducationBranch | null;
  isEn?: boolean;
}

export function EducationBranchModal({
  isOpen,
  onClose,
  onSave,
  branch,
  isEn = false,
}: EducationBranchModalProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const latRef = useRef<HTMLInputElement>(null);
  const lngRef = useRef<HTMLInputElement>(null);

  const bf = useBranchForm({ branch, isOpen, isEn, onSave, onClose });

  if (!isOpen) return null;

  const handleSubmit = async () => {
    const invalid = await bf.submit();
    if (invalid) {
      const refs: Record<keyof BranchFieldErrors, React.RefObject<HTMLInputElement>> = {
        name: nameRef,
        phone: phoneRef,
        latitude: latRef,
        longitude: lngRef,
      };
      focusAndScroll(refs[invalid].current);
    }
  };

  const title = bf.isEdit
    ? isEn ? "Edit branch" : "تعديل فرع"
    : isEn ? "Add branch" : "إضافة فرع";
  const monoFieldCls = `${FIELD_CLS} font-mono tabular-nums`;

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Cancel" : "إلغاء"}
      </button>
      <button type="button" onClick={handleSubmit} disabled={bf.saving} className={BTN_PRIMARY_CLS}>
        {bf.saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {bf.saving
            ? isEn ? "Saving..." : "جارٍ الحفظ..."
            : isEn ? "Save" : "حفظ"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
      <form
        key={branch?.id || "new"}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
        className="space-y-3.5"
      >
        {bf.submitError ? (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {bf.submitError}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="branch-name" className={LABEL_CLS}>
              {isEn ? "Branch name *" : "اسم الفرع *"}
            </label>
            <input
              ref={nameRef}
              id="branch-name"
              type="text"
              value={bf.name}
              onChange={(e) => {
                bf.setName(e.target.value);
                if (bf.errors.name) bf.setErrors((p) => ({ ...p, name: undefined }));
              }}
              className={FIELD_CLS}
            />
            {bf.errors.name ? <p role="alert" className={ERROR_CLS}>{bf.errors.name}</p> : null}
          </div>

          <div className="space-y-1">
            <label htmlFor="branch-phone" className={LABEL_CLS}>
              {isEn ? "Phone *" : "الهاتف *"}
            </label>
            <input
              ref={phoneRef}
              id="branch-phone"
              type="tel"
              dir="ltr"
              value={bf.phone}
              onChange={(e) => {
                bf.setPhone(e.target.value);
                if (bf.errors.phone) bf.setErrors((p) => ({ ...p, phone: undefined }));
              }}
              className={monoFieldCls}
            />
            {bf.errors.phone ? <p role="alert" className={ERROR_CLS}>{bf.errors.phone}</p> : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="branch-city" className={LABEL_CLS}>
              {isEn ? "City" : "المدينة"}
            </label>
            <input
              id="branch-city"
              type="text"
              value={bf.city}
              onChange={(e) => bf.setCity(e.target.value)}
              className={FIELD_CLS}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="branch-address" className={LABEL_CLS}>
              {isEn ? "Address" : "العنوان"}
            </label>
            <input
              id="branch-address"
              type="text"
              value={bf.address}
              onChange={(e) => bf.setAddress(e.target.value)}
              className={FIELD_CLS}
            />
          </div>
        </div>

        <BranchClassroomsSection
          isEn={isEn}
          classrooms={bf.classrooms}
          onAdd={bf.addClassroom}
          onRemove={bf.removeClassroom}
          onUpdate={bf.updateClassroom}
        />

        <FormSection
          label={isEn ? "Map location" : "الموقع على الخريطة"}
          defaultOpen={bf.hasMapValues}
        >
          <div className="space-y-1">
            <label htmlFor="branch-maps-url" className={LABEL_CLS}>
              {isEn ? "Google Maps link" : "رابط خرائط جوجل"}
            </label>
            <input
              id="branch-maps-url"
              type="url"
              dir="ltr"
              value={bf.googleMapsUrl}
              onChange={(e) => bf.setGoogleMapsUrl(e.target.value)}
              className={FIELD_CLS}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor="branch-latitude" className={LABEL_CLS}>
                {isEn ? "Latitude" : "خط العرض"}
              </label>
              <input
                ref={latRef}
                id="branch-latitude"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={bf.latitude}
                onChange={(e) => {
                  bf.setLatitude(e.target.value);
                  if (bf.errors.latitude || bf.errors.longitude) {
                    bf.setErrors((p) => ({ ...p, latitude: undefined, longitude: undefined }));
                  }
                }}
                className={monoFieldCls}
              />
              {bf.errors.latitude ? (
                <p role="alert" className={ERROR_CLS}>{bf.errors.latitude}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label htmlFor="branch-longitude" className={LABEL_CLS}>
                {isEn ? "Longitude" : "خط الطول"}
              </label>
              <input
                ref={lngRef}
                id="branch-longitude"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={bf.longitude}
                onChange={(e) => {
                  bf.setLongitude(e.target.value);
                  if (bf.errors.latitude || bf.errors.longitude) {
                    bf.setErrors((p) => ({ ...p, latitude: undefined, longitude: undefined }));
                  }
                }}
                className={monoFieldCls}
              />
              {bf.errors.longitude ? (
                <p role="alert" className={ERROR_CLS}>{bf.errors.longitude}</p>
              ) : null}
            </div>
          </div>
        </FormSection>

        <FormSection
          label={isEn ? "Contact & management" : "التواصل والإدارة"}
          defaultOpen={bf.hasContactValues}
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="branch-email" className={LABEL_CLS}>
                {isEn ? "Email" : "البريد الإلكتروني"}
              </label>
              <input
                id="branch-email"
                type="email"
                dir="ltr"
                value={bf.email}
                onChange={(e) => bf.setEmail(e.target.value)}
                className={FIELD_CLS}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="branch-working-hours" className={LABEL_CLS}>
                {isEn ? "Working hours" : "ساعات العمل"}
              </label>
              <input
                id="branch-working-hours"
                type="text"
                value={bf.workingHours}
                onChange={(e) => bf.setWorkingHours(e.target.value)}
                className={FIELD_CLS}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor="branch-manager-name" className={LABEL_CLS}>
                {isEn ? "Manager name" : "اسم المدير"}
              </label>
              <input
                id="branch-manager-name"
                type="text"
                value={bf.managerName}
                onChange={(e) => bf.setManagerName(e.target.value)}
                className={FIELD_CLS}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="branch-manager-phone" className={LABEL_CLS}>
                {isEn ? "Manager phone" : "هاتف المدير"}
              </label>
              <input
                id="branch-manager-phone"
                type="tel"
                dir="ltr"
                value={bf.managerPhone}
                onChange={(e) => bf.setManagerPhone(e.target.value)}
                className={monoFieldCls}
              />
            </div>
          </div>
        </FormSection>

        {bf.isEdit ? (
          <div className="flex min-h-11 items-center justify-between gap-2 border-t border-border/70 pt-3">
            <label htmlFor="branch-active" className="cursor-pointer text-xs font-medium text-foreground">
              {isEn ? "Branch active" : "الفرع نشط"}
            </label>
            <Switch
              id="branch-active"
              checked={bf.isActive}
              onCheckedChange={bf.setIsActive}
            />
          </div>
        ) : null}
      </form>
    </FormSheet>
  );
}
