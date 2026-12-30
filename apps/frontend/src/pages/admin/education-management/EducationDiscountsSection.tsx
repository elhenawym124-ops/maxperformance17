import React, { useMemo, useState } from "react";
import {
  Percent,
  Plus,
  Trash2,
  Pencil,
  Tag,
  Users,
  Banknote,
  AlertCircle,
} from "lucide-react";
import { Switch } from "../../../components/ui/switch";
import type { EducationCustomDiscount } from "./types";
import { DiscountModal } from "./forms/money/DiscountModal";

export interface EducationDiscountsSectionProps {
  discounts: EducationCustomDiscount[];
  onAdd: (disc: Omit<EducationCustomDiscount, "id">) => Promise<void>;
  onUpdate: (id: string, patch: Partial<EducationCustomDiscount>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onToggle: (id: string, active?: boolean) => Promise<void>;
  saving?: boolean;
  isEn?: boolean;
}

export const EducationDiscountsSection: React.FC<EducationDiscountsSectionProps> = ({
  discounts,
  onAdd,
  onUpdate,
  onDelete,
  onToggle,
  saving = false,
  isEn = false,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<EducationCustomDiscount | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const activeCount = useMemo(
    () => (Array.isArray(discounts) ? discounts.filter((d) => d.isActive).length : 0),
    [discounts],
  );

  const openCreateModal = () => {
    setEditingDiscount(null);
    setModalOpen(true);
  };

  const openEditModal = (d: EducationCustomDiscount) => {
    setEditingDiscount(d);
    setModalOpen(true);
  };

  const handleSaveDiscount = async (payload: Omit<EducationCustomDiscount, "id">) => {
    if (editingDiscount) {
      await onUpdate(editingDiscount.id, payload);
    } else {
      await onAdd(payload);
    }
    setModalOpen(false);
  };

  const handleDelete = async (id: string) => {
    setSubmitting(true);
    try {
      await onDelete(id);
      setDeleteConfirmId(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="p-4 sm:p-5 border-b border-border/60 space-y-3.5">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Tag className="w-4 h-4 text-success dark:text-success shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-foreground truncate">
                {isEn ? "Discounts" : "الخصومات"}
              </h4>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-success/10 text-success dark:text-success border border-success/20 tabular-nums shrink-0">
                {activeCount}/{discounts.length}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold rounded-lg transition-all active:scale-[0.98] disabled:opacity-50 shrink-0 shadow-xs"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isEn ? "Add discount" : "إضافة خصم"}</span>
        </button>
      </div>

      {/* Discounts List */}
      <div className="space-y-2 pt-1">
        {(!discounts || discounts.length === 0) ? (
          <div className="p-4 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
            {isEn
              ? "No discounts yet"
              : "لا توجد خصومات"}
          </div>
        ) : (
          <div className="divide-y divide-border/70 md:grid md:grid-cols-2 md:gap-2.5 md:divide-y-0">
            {discounts.map((discount) => {
              const isPercentage = discount.type === "PERCENTAGE";
              return (
                <div
                  key={discount.id}
                  className={`flex items-start justify-between gap-2.5 py-3 transition-all md:rounded-xl md:border md:p-3 ${
                    discount.isActive
                      ? "md:border-border/70"
                      : "opacity-70 md:border-border/40 md:bg-muted/30"
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-foreground truncate">
                        {isEn ? discount.nameEn || discount.nameAr : discount.nameAr}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${
                          isPercentage
                            ? "bg-primary/10 text-primary dark:text-primary border border-primary/20"
                            : "bg-success/10 text-success dark:text-success border border-success/20"
                        }`}
                      >
                        {isPercentage ? <Percent className="w-2.5 h-2.5" /> : <Banknote className="w-2.5 h-2.5" />}
                        {discount.value} {isPercentage ? "%" : isEn ? "EGP" : "ج.م"}
                      </span>
                      {discount.code && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono bg-primary/10 text-primary dark:text-primary border border-primary/20">
                          {isEn ? "Code: " : "كود: "}
                          {discount.code}
                        </span>
                      )}
                      {discount.minSiblings && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-warning/10 text-warning dark:text-warning border border-warning/20">
                          <Users className="w-2.5 h-2.5" />
                          {isEn ? `Siblings (${discount.minSiblings}+)` : `للأخوة (${discount.minSiblings}+)`}
                        </span>
                      )}
                    </div>

                    {discount.description && (
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {discount.description}
                      </p>
                    )}
                  </div>

                  {/* Actions & Toggle */}
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(discount)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                      title={isEn ? "Edit discount" : "تعديل الخصم"}
                      aria-label={isEn ? "Edit discount" : "تعديل الخصم"}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(discount.id)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      title={isEn ? "Delete discount" : "حذف الخصم"}
                      aria-label={isEn ? "Delete discount" : "حذف الخصم"}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <div className="h-4 w-px bg-border/70 mx-0.5" />
                    <Switch
                      checked={discount.isActive}
                      disabled={saving}
                      onCheckedChange={(val) => onToggle(discount.id, Boolean(val))}
                      aria-label={isEn ? "Toggle discount status" : "تبديل تفعيل الخصم"}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Inline Popover / Dialog */}
      {deleteConfirmId && (
        <div className="p-3 rounded-xl border border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-destructive dark:text-destructive font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{isEn ? "Are you sure you want to delete this discount?" : "هل أنت متأكد من حذف قاعدة الخصم هذه؟"}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDeleteConfirmId(null)}
              className="px-2.5 py-1 text-xs rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            >
              {isEn ? "Cancel" : "إلغاء"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDelete(deleteConfirmId)}
              className="px-2.5 py-1 text-xs rounded-lg bg-destructive text-white hover:bg-destructive font-semibold transition-all active:scale-[0.98]"
            >
              {submitting ? "..." : isEn ? "Delete" : "تأكيد الحذف"}
            </button>
          </div>
        </div>
      )}

      {modalOpen ? (
        <DiscountModal
          key={editingDiscount?.id ?? "new"}
          discount={editingDiscount}
          isEn={isEn}
          onClose={() => setModalOpen(false)}
          onSave={handleSaveDiscount}
        />
      ) : null}
    </section>
  );
};

export default EducationDiscountsSection;
