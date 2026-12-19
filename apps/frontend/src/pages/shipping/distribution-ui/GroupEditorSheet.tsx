import React from "react";
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  CheckIcon,
  ChevronDownIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "../../../components/ui/sheet";
import {
  blankMember,
  EXHAUSTED_LABELS,
  listToText,
  RESET_LABELS,
  STRATEGY_LABELS,
  textToList,
  WEEKDAY_LABELS,
  type CarrierOption,
  type GroupEditorState,
  type MemberEditor,
} from "./groupModel";
import GovernorateMultiSelect from "./GovernorateMultiSelect";

interface GroupEditorSheetProps {
  editor: GroupEditorState | null;
  carriers: CarrierOption[];
  saving: boolean;
  onClose: () => void;
  onChange: React.Dispatch<React.SetStateAction<GroupEditorState | null>>;
  onSave: () => void;
}

const CONTROL_CLASS =
  "h-11 w-full rounded-lg border border-border/80 bg-background px-3 text-base text-foreground outline-hidden transition-colors caret-primary placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15 sm:h-9 sm:px-2.5 sm:text-xs";
const NUMBER_CLASS = `${CONTROL_CLASS} text-start font-mono tabular-nums`;
const FIELD_LABEL = "mb-1 block text-[11px] font-semibold text-foreground";
const MEMBER_FIELD =
  "h-10 w-full rounded-lg border border-border/80 bg-background px-2.5 text-base text-foreground outline-hidden transition-colors caret-primary placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15 sm:h-9 sm:px-2 sm:text-xs";
const MEMBER_NUMBER = `${MEMBER_FIELD} text-start font-mono tabular-nums`;
const MEMBER_LABEL = "mb-1 block text-[10px] font-medium text-muted-foreground";
const PRIMARY_BUTTON =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 sm:h-9";
const SECONDARY_BUTTON =
  "inline-flex h-11 items-center justify-center rounded-lg border border-border/80 bg-background px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:opacity-50 sm:h-9";

const GroupEditorSheet: React.FC<GroupEditorSheetProps> = ({
  editor,
  carriers,
  saving,
  onClose,
  onChange,
  onSave,
}) => {
  if (!editor) return null;

  const activeCarriers = carriers.filter((carrier) => carrier.isActive !== false);
  const update = (patch: Partial<GroupEditorState>) =>
    onChange((previous) => (previous ? { ...previous, ...patch } : previous));
  const updateMember = (index: number, patch: Partial<MemberEditor>) =>
    onChange((previous) =>
      previous
        ? {
            ...previous,
            members: previous.members.map((member, memberIndex) =>
              memberIndex === index ? { ...member, ...patch } : member,
            ),
          }
        : previous,
    );
  const addMember = () => {
    const used = new Set(editor.members.map((member) => member.shippingCompanyId));
    const next = activeCarriers.find((carrier) => !used.has(carrier.id)) || activeCarriers[0];
    if (!next) return;
    update({ members: [...editor.members, blankMember(next.id, editor.members.length)] });
  };
  const scopeFilterCount =
    [
      editor.scopeGovs,
      editor.scopeExcluded,
      editor.scopeCities,
      editor.scopeStoreIds,
      editor.minCod,
      editor.maxCod,
      editor.minWeight,
      editor.maxWeight,
      editor.hourStart,
      editor.hourEnd,
      editor.productIds,
      editor.excludeProductIds,
    ].filter((value) => value.trim() !== "").length + (editor.weekdays.length > 0 ? 1 : 0);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <SheetContent
        side="left"
        showCloseButton={false}
        className="gap-0 border-border/70 bg-card p-0 text-foreground shadow-2xl data-[side=left]:w-full data-[side=left]:sm:max-w-[min(720px,92vw)]"
      >
        <form
          data-testid="group-editor"
          dir="rtl"
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
          className="flex h-full min-h-0 flex-col"
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/70 px-4 py-3.5 sm:px-6">
            <div className="min-w-0">
              <SheetTitle className="text-base font-bold tracking-tight text-foreground">
                {editor.id ? "تعديل مجموعة التوزيع" : "مجموعة توزيع جديدة"}
              </SheetTitle>
              <SheetDescription className="sr-only">
                إعدادات المجموعة والأعضاء والنطاق والشركات البديلة.
              </SheetDescription>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="إغلاق المحرر"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.97] disabled:opacity-40 sm:size-8"
            >
              <XMarkIcon className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
            <div className="space-y-5">
              <section aria-labelledby="dist-group-basic-heading">
                <h3 id="dist-group-basic-heading" className="text-xs font-bold text-foreground">
                  الإعداد الأساسي
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="dist-group-name" className={FIELD_LABEL}>
                      اسم المجموعة
                    </label>
                    <input
                      id="dist-group-name"
                      data-testid="group-name"
                      value={editor.name}
                      onChange={(event) => update({ name: event.target.value })}
                      placeholder="مثال: توزيع القاهرة اليومي"
                      className={CONTROL_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="dist-group-strategy" className={FIELD_LABEL}>
                      الاستراتيجية
                    </label>
                    <select
                      id="dist-group-strategy"
                      data-testid="group-strategy"
                      value={editor.strategy}
                      onChange={(event) => update({ strategy: event.target.value })}
                      className={CONTROL_CLASS}
                    >
                      {Object.entries(STRATEGY_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="dist-group-reset" className={FIELD_LABEL}>
                      فترة التصفير
                    </label>
                    <select
                      id="dist-group-reset"
                      data-testid="group-reset"
                      value={editor.resetPeriod}
                      onChange={(event) => update({ resetPeriod: event.target.value })}
                      className={CONTROL_CLASS}
                    >
                      {Object.entries(RESET_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="dist-group-exhausted" className={FIELD_LABEL}>
                      عند انتهاء الحصة
                    </label>
                    <select
                      id="dist-group-exhausted"
                      data-testid="group-exhausted"
                      value={editor.onExhausted}
                      onChange={(event) => update({ onExhausted: event.target.value })}
                      className={CONTROL_CLASS}
                    >
                      {Object.entries(EXHAUSTED_LABELS)
                        .filter(([value]) => value !== "FALLBACK_CARRIER" || editor.allowCarrierFallback)
                        .map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="dist-group-priority" className={FIELD_LABEL}>
                      أولوية المجموعة
                    </label>
                    <input
                      id="dist-group-priority"
                      data-testid="group-priority"
                      type="number"
                      min={0}
                      dir="ltr"
                      value={editor.priority}
                      onChange={(event) => update({ priority: event.target.value })}
                      className={NUMBER_CLASS}
                    />
                  </div>
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-xs font-semibold text-foreground sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={editor.isActive}
                      onChange={(event) => update({ isActive: event.target.checked })}
                      className="size-4 rounded border-border accent-primary"
                    />
                    المجموعة نشطة
                  </label>
                </div>
              </section>

              <section className="border-t border-border/60 pt-4" aria-labelledby="dist-group-members-heading">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id="dist-group-members-heading" className="flex items-center gap-2 text-xs font-bold text-foreground">
                    أعضاء المجموعة
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
                      {editor.members.length}
                    </span>
                  </h3>
                  <button
                    type="button"
                    data-testid="add-group-member"
                    onClick={addMember}
                    disabled={activeCarriers.length === 0}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-3 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:opacity-40 sm:h-8"
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                    إضافة عضو
                  </button>
                </div>
                <div className="mt-3 divide-y divide-border/60">
                  {editor.members.map((member, index) => {
                    const availableCarriers = carriers.filter(
                      (carrier) =>
                        carrier.isActive !== false || carrier.id === member.shippingCompanyId,
                    );
                    return (
                      <div
                        key={index}
                        className="py-3 first:pt-0 last:pb-0"
                        data-testid={`group-member-row-${index}`}
                      >
                        <div className="flex flex-wrap items-end gap-2">
                          <div className="min-w-[180px] flex-1">
                            <label htmlFor={`member-carrier-${index}`} className={MEMBER_LABEL}>
                              شركة الشحن
                            </label>
                            <select
                              id={`member-carrier-${index}`}
                              data-testid={`member-carrier-${index}`}
                              value={member.shippingCompanyId}
                              onChange={(event) =>
                                updateMember(index, { shippingCompanyId: event.target.value })
                              }
                              className={CONTROL_CLASS}
                            >
                              {availableCarriers.map((carrier) => (
                                <option key={carrier.id} value={carrier.id}>
                                  {carrier.name}
                                  {carrier.isActive === false ? " (موقوفة)" : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                          <label className="inline-flex h-11 cursor-pointer items-center gap-1.5 px-1 text-[11px] font-medium text-foreground sm:h-9">
                            <input
                              type="checkbox"
                              checked={member.isActive}
                              onChange={(event) => updateMember(index, { isActive: event.target.checked })}
                              className="size-4 rounded border-border accent-primary"
                            />
                            نشط
                          </label>
                          <button
                            type="button"
                            aria-label={`حذف العضو ${index + 1}`}
                            onClick={() =>
                              update({
                                members: editor.members.filter((_, memberIndex) => memberIndex !== index),
                              })
                            }
                            className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-destructive/60 active:scale-[0.97] sm:size-9"
                          >
                            <TrashIcon className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-x-2.5 gap-y-3 sm:grid-cols-3">
                          <div>
                            <label htmlFor={`member-priority-${index}`} className={MEMBER_LABEL}>
                              الأولوية
                            </label>
                            <input
                              id={`member-priority-${index}`}
                              data-testid={`member-priority-${index}`}
                              type="number"
                              min={0}
                              dir="ltr"
                              value={member.priority}
                              onChange={(event) => updateMember(index, { priority: event.target.value })}
                              className={MEMBER_NUMBER}
                            />
                          </div>
                          <div>
                            <label htmlFor={`member-weight-${index}`} className={MEMBER_LABEL}>
                              الوزن/النسبة
                            </label>
                            <input
                              id={`member-weight-${index}`}
                              data-testid={`member-weight-${index}`}
                              type="number"
                              min={1}
                              dir="ltr"
                              value={member.weight}
                              onChange={(event) => updateMember(index, { weight: event.target.value })}
                              className={MEMBER_NUMBER}
                            />
                          </div>
                          <div>
                            <label htmlFor={`member-quota-${index}`} className={MEMBER_LABEL}>
                              الحصة (فاضي = بلا حد)
                            </label>
                            <input
                              id={`member-quota-${index}`}
                              data-testid={`member-quota-${index}`}
                              type="number"
                              min={0}
                              dir="ltr"
                              value={member.quota}
                              onChange={(event) => updateMember(index, { quota: event.target.value })}
                              placeholder="بلا حد"
                              className={MEMBER_NUMBER}
                            />
                          </div>
                          <div>
                            <label htmlFor={`member-cost-${index}`} className={MEMBER_LABEL}>
                              التكلفة (ج.م)
                            </label>
                            <input
                              id={`member-cost-${index}`}
                              data-testid={`member-cost-${index}`}
                              type="number"
                              min={0}
                              step="0.01"
                              dir="ltr"
                              value={member.cost}
                              onChange={(event) => updateMember(index, { cost: event.target.value })}
                              placeholder="اختياري"
                              className={MEMBER_NUMBER}
                            />
                          </div>
                          <div>
                            <label htmlFor={`member-eta-${index}`} className={MEMBER_LABEL}>
                              مدة التوصيل (يوم)
                            </label>
                            <input
                              id={`member-eta-${index}`}
                              data-testid={`member-eta-${index}`}
                              type="number"
                              min={0}
                              dir="ltr"
                              value={member.etaDays}
                              onChange={(event) => updateMember(index, { etaDays: event.target.value })}
                              placeholder="اختياري"
                              className={MEMBER_NUMBER}
                            />
                          </div>
                          <div>
                            <label htmlFor={`member-batch-${index}`} className={MEMBER_LABEL}>
                              ترتيب الدفعة
                            </label>
                            <input
                              id={`member-batch-${index}`}
                              data-testid={`member-batch-${index}`}
                              type="number"
                              min={0}
                              dir="ltr"
                              value={member.batchOrder}
                              onChange={(event) => updateMember(index, { batchOrder: event.target.value })}
                              className={MEMBER_NUMBER}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <details className="group border-t border-border/60 pt-4">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-xs font-bold text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <AdjustmentsHorizontalIcon className="size-4 text-primary" aria-hidden="true" />
                    شروط التطبيق
                    {scopeFilterCount > 0 ? (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-primary/10 px-1.5 font-mono text-[10px] font-semibold tabular-nums text-primary">
                        {scopeFilterCount}
                      </span>
                    ) : null}
                  </span>
                  <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>

                <div className="mt-4 space-y-4">
                  <div>
                    <h4 className="mb-2 text-[11px] font-semibold text-muted-foreground">النطاق الجغرافي</h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <GovernorateMultiSelect
                          label="المحافظات المغطاة"
                          value={textToList(editor.scopeGovs)}
                          onChange={(next) => update({ scopeGovs: listToText(next) })}
                          emptyLabel="كل المحافظات"
                          testId="group-governorates"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <GovernorateMultiSelect
                          label="محافظات مستبعدة"
                          value={textToList(editor.scopeExcluded)}
                          onChange={(next) => update({ scopeExcluded: listToText(next) })}
                          emptyLabel="لا يوجد استبعاد"
                          testId="group-excluded"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="dist-group-cities" className={FIELD_LABEL}>
                          مدن محددة
                        </label>
                        <input
                          id="dist-group-cities"
                          data-testid="group-cities"
                          value={editor.scopeCities}
                          onChange={(event) => update({ scopeCities: event.target.value })}
                          placeholder="فاضي = كل المدن"
                          className={CONTROL_CLASS}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-[11px] font-semibold text-muted-foreground">قيمة الطلب والوزن</h4>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div>
                        <label htmlFor="dist-group-min-cod" className={FIELD_LABEL}>
                          أقل COD (ج.م)
                        </label>
                        <input
                          id="dist-group-min-cod"
                          data-testid="group-min-cod"
                          type="number"
                          min={0}
                          dir="ltr"
                          value={editor.minCod}
                          onChange={(event) => update({ minCod: event.target.value })}
                          placeholder="بدون حد"
                          className={NUMBER_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="dist-group-max-cod" className={FIELD_LABEL}>
                          أقصى COD (ج.م)
                        </label>
                        <input
                          id="dist-group-max-cod"
                          data-testid="group-max-cod"
                          type="number"
                          min={0}
                          dir="ltr"
                          value={editor.maxCod}
                          onChange={(event) => update({ maxCod: event.target.value })}
                          placeholder="بدون حد"
                          className={NUMBER_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="dist-group-min-weight" className={FIELD_LABEL}>
                          أقل وزن (كجم)
                        </label>
                        <input
                          id="dist-group-min-weight"
                          data-testid="group-min-weight"
                          type="number"
                          min={0}
                          step="0.1"
                          dir="ltr"
                          value={editor.minWeight}
                          onChange={(event) => update({ minWeight: event.target.value })}
                          placeholder="بدون حد"
                          className={NUMBER_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="dist-group-max-weight" className={FIELD_LABEL}>
                          أقصى وزن (كجم)
                        </label>
                        <input
                          id="dist-group-max-weight"
                          data-testid="group-max-weight"
                          type="number"
                          min={0}
                          step="0.1"
                          dir="ltr"
                          value={editor.maxWeight}
                          onChange={(event) => update({ maxWeight: event.target.value })}
                          placeholder="بدون حد"
                          className={NUMBER_CLASS}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-[11px] font-semibold text-muted-foreground">أوقات التشغيل</h4>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div>
                        <label htmlFor="dist-group-hour-start" className={FIELD_LABEL}>
                          من الساعة
                        </label>
                        <input
                          id="dist-group-hour-start"
                          data-testid="group-hour-start"
                          type="number"
                          min={0}
                          max={23}
                          dir="ltr"
                          value={editor.hourStart}
                          onChange={(event) => update({ hourStart: event.target.value })}
                          placeholder="0 — 23"
                          className={NUMBER_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="dist-group-hour-end" className={FIELD_LABEL}>
                          إلى الساعة
                        </label>
                        <input
                          id="dist-group-hour-end"
                          data-testid="group-hour-end"
                          type="number"
                          min={0}
                          max={23}
                          dir="ltr"
                          value={editor.hourEnd}
                          onChange={(event) => update({ hourEnd: event.target.value })}
                          placeholder="0 — 23"
                          className={NUMBER_CLASS}
                        />
                      </div>
                    </div>
                    <span className="mb-1.5 mt-3 block text-[11px] font-semibold text-foreground">أيام العمل</span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="أيام العمل">
                      {WEEKDAY_LABELS.map((label, day) => {
                        const selected = editor.weekdays.includes(day);
                        return (
                          <label
                            key={label}
                            className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-within:ring-2 focus-within:ring-primary/70 sm:min-h-8 ${
                              selected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border/70 bg-background text-foreground hover:bg-muted/40"
                            }`}
                          >
                            <input
                              type="checkbox"
                              data-testid={`group-weekday-${day}`}
                              checked={selected}
                              onChange={(event) => {
                                const next = event.target.checked
                                  ? [...new Set([...editor.weekdays, day])]
                                  : editor.weekdays.filter((value) => value !== day);
                                update({ weekdays: next });
                              }}
                              className="sr-only"
                            />
                            {selected ? <CheckIcon className="size-3" aria-hidden="true" /> : null}
                            {label}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-[11px] font-semibold text-muted-foreground">المتاجر والمنتجات</h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label htmlFor="dist-group-store-ids" className={FIELD_LABEL}>
                          معرّفات المتاجر
                        </label>
                        <input
                          id="dist-group-store-ids"
                          data-testid="group-store-ids"
                          value={editor.scopeStoreIds}
                          onChange={(event) => update({ scopeStoreIds: event.target.value })}
                          placeholder="فاضي = كل المتاجر"
                          className={CONTROL_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="dist-group-product-ids" className={FIELD_LABEL}>
                          معرّفات منتجات محددة
                        </label>
                        <input
                          id="dist-group-product-ids"
                          data-testid="group-product-ids"
                          value={editor.productIds}
                          onChange={(event) => update({ productIds: event.target.value })}
                          placeholder="فاضي = كل المنتجات"
                          className={CONTROL_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="dist-group-exclude-product-ids" className={FIELD_LABEL}>
                          منتجات مستبعدة
                        </label>
                        <input
                          id="dist-group-exclude-product-ids"
                          data-testid="group-exclude-product-ids"
                          value={editor.excludeProductIds}
                          onChange={(event) => update({ excludeProductIds: event.target.value })}
                          placeholder="معرّفات مفصولة بفاصلة"
                          className={CONTROL_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </details>

              <section className="border-t border-border/60 pt-4" aria-labelledby="dist-group-fallback-heading">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 id="dist-group-fallback-heading" className="text-xs font-bold text-foreground">
                      التحويل التلقائي لشركة بديلة
                    </h3>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      عند فشل شركة الشحن أو انتهاء الحصة.
                    </p>
                  </div>
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-border/70 bg-background px-3 text-[11px] font-semibold text-foreground">
                    <input
                      type="checkbox"
                      data-testid="group-allow-fallback"
                      checked={editor.allowCarrierFallback}
                      onChange={(event) => {
                        const allowed = event.target.checked;
                        update({
                          allowCarrierFallback: allowed,
                          ...(!allowed && editor.onExhausted === "FALLBACK_CARRIER"
                            ? { onExhausted: "STOP_AND_ALERT" }
                            : {}),
                        });
                      }}
                      className="size-4 rounded border-border accent-primary"
                    />
                    مسموح
                  </label>
                </div>
                {editor.allowCarrierFallback ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {carriers
                      .filter(
                        (carrier) =>
                          carrier.isActive !== false || editor.fallbackCarrierIds.includes(carrier.id),
                      )
                      .map((carrier) => {
                        const checked = editor.fallbackCarrierIds.includes(carrier.id);
                        return (
                          <label
                            key={carrier.id}
                            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[11px] font-medium transition-colors focus-within:ring-2 focus-within:ring-primary/70 sm:min-h-9 ${
                              checked
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border/70 bg-background text-foreground hover:bg-muted/40"
                            }`}
                          >
                            <input
                              type="checkbox"
                              data-testid={`fallback-carrier-${carrier.id}`}
                              checked={checked}
                              onChange={(event) => {
                                const next = event.target.checked
                                  ? [...editor.fallbackCarrierIds, carrier.id]
                                  : editor.fallbackCarrierIds.filter((id) => id !== carrier.id);
                                update({ fallbackCarrierIds: [...new Set(next)] });
                              }}
                              className="sr-only"
                            />
                            {checked ? <CheckIcon className="size-3.5" aria-hidden="true" /> : null}
                            {carrier.name}
                            {carrier.isActive === false ? " (موقوفة)" : ""}
                          </label>
                        );
                      })}
                  </div>
                ) : (
                  <p className="mt-2 rounded-lg border border-dashed border-border/70 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
                    متوقف — لن يتم تحويل الطلب لشركة أخرى تلقائيًا.
                  </p>
                )}
              </section>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t border-border/70 bg-card px-4 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:px-6 sm:pb-3">
            <button type="submit" data-testid="save-group" disabled={saving} className={`${PRIMARY_BUTTON} flex-1 sm:flex-none`}>
              {saving ? (
                <ArrowPathIcon className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckIcon className="size-3.5" aria-hidden="true" />
              )}
              {saving ? "جاري الحفظ..." : "حفظ المجموعة"}
            </button>
            <button type="button" onClick={onClose} disabled={saving} className={SECONDARY_BUTTON}>
              إلغاء
            </button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
};

export default GroupEditorSheet;
