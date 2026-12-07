import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  CircleStackIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { devFetch } from "./devApi";
import {
  DevMetafield,
  DevMetafieldOwnerOption,
  formatDateTime,
} from "./devTypes";

const OWNER_TYPES = ["PRODUCT", "ORDER", "CUSTOMER"] as const;
const METAFIELD_TYPES = [
  { value: "single_line_text_field", labelAr: "نص سطر واحد", labelEn: "Single-line text" },
  { value: "multi_line_text_field", labelAr: "نص متعدد الأسطر", labelEn: "Multi-line text" },
  { value: "number_integer", labelAr: "رقم صحيح", labelEn: "Integer number" },
  { value: "number_decimal", labelAr: "رقم عشري", labelEn: "Decimal number" },
  { value: "boolean", labelAr: "قيمة منطقية (true/false)", labelEn: "Boolean" },
  { value: "json", labelAr: "كائن JSON", labelEn: "JSON object" },
] as const;

const MetafieldsTab: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [items, setItems] = useState<DevMetafield[]>([]);
  const [loading, setLoading] = useState(true);
  const [ownerTypeFilter, setOwnerTypeFilter] = useState<string>("");
  const [namespaceFilter, setNamespaceFilter] = useState("");

  // Create / Upsert / Edit dialog
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DevMetafield | null>(null);
  const [ownerType, setOwnerType] = useState<"PRODUCT" | "ORDER" | "CUSTOMER">("PRODUCT");
  const [owners, setOwners] = useState<DevMetafieldOwnerOption[]>([]);
  const [ownerId, setOwnerId] = useState("");
  const [namespace, setNamespace] = useState("custom");
  const [keyName, setKeyName] = useState("");
  const [fieldType, setFieldType] = useState<string>("single_line_text_field");
  const [rawValue, setRawValue] = useState("");
  const [saving, setSaving] = useState(false);

  const loadMetafields = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (ownerTypeFilter) qs.set("ownerType", ownerTypeFilter);
      if (namespaceFilter.trim()) qs.set("namespace", namespaceFilter.trim().toLowerCase());
      const res = await devFetch<{ metafields: DevMetafield[] }>(
        `/metafields${qs.toString() ? `?${qs.toString()}` : ""}`,
      );
      setItems(res.metafields || []);
    } catch (err) {
      toast.error((err as Error).message || (isEn ? "Failed to load metafields" : "تعذر تحميل الحقول"));
    } finally {
      setLoading(false);
    }
  }, [isEn, namespaceFilter, ownerTypeFilter]);

  useEffect(() => {
    void loadMetafields();
  }, [loadMetafields]);

  const loadOwnerOptions = useCallback(
    async (targetType: "PRODUCT" | "ORDER" | "CUSTOMER") => {
      try {
        const res = await devFetch<{ items: DevMetafieldOwnerOption[] }>(
          `/metafields/owners?ownerType=${targetType}&limit=25`,
        );
        const list = res.items || [];
        setOwners(list);
        if (!editingItem && list.length > 0 && !ownerId) {
          setOwnerId(list[0].id);
        }
      } catch {
        setOwners([]);
      }
    },
    [editingItem, ownerId],
  );

  useEffect(() => {
    if (modalOpen && !editingItem) {
      void loadOwnerOptions(ownerType);
    }
  }, [editingItem, loadOwnerOptions, modalOpen, ownerType]);

  const openCreateModal = () => {
    setEditingItem(null);
    setOwnerType("PRODUCT");
    setOwnerId("");
    setNamespace("custom");
    setKeyName("");
    setFieldType("single_line_text_field");
    setRawValue("");
    setModalOpen(true);
  };

  const openEditModal = (row: DevMetafield) => {
    setEditingItem(row);
    setOwnerType(row.ownerType);
    setOwnerId(row.ownerId);
    setNamespace(row.namespace);
    setKeyName(row.key);
    setFieldType(row.type);
    setRawValue(typeof row.value === "string" ? row.value : String(row.value ?? ""));
    setModalOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let parsedValue: unknown = rawValue;
      if (fieldType === "json") {
        try {
          parsedValue = JSON.parse(rawValue);
        } catch {
          toast.error(isEn ? "Invalid JSON value" : "صيغة JSON غير صالحة");
          setSaving(false);
          return;
        }
      } else if (fieldType === "boolean") {
        parsedValue = rawValue.trim().toLowerCase() === "true";
      }

      if (editingItem) {
        await devFetch(`/metafields/${editingItem.id}`, {
          method: "PUT",
          body: JSON.stringify({ type: fieldType, value: parsedValue }),
        });
        toast.success(isEn ? "Metafield updated" : "تم تحديث الحقل المخصص");
      } else {
        await devFetch("/metafields", {
          method: "POST",
          body: JSON.stringify({
            ownerType,
            ownerId: ownerId.trim(),
            namespace: namespace.trim() || "custom",
            key: keyName.trim(),
            type: fieldType,
            value: parsedValue,
          }),
        });
        toast.success(isEn ? "Metafield saved" : "تم حفظ الحقل المخصص بنجاح");
      }
      setModalOpen(false);
      await loadMetafields();
    } catch (err) {
      toast.error((err as Error).message || (isEn ? "Failed to save" : "تعذر الحفظ"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await devFetch(`/metafields/${id}`, { method: "DELETE" });
      toast.success(isEn ? "Metafield deleted" : "تم حذف الحقل المخصص");
      await loadMetafields();
    } catch (err) {
      toast.error((err as Error).message || (isEn ? "Delete failed" : "تعذر الحذف"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            {isEn ? "Custom Resource Metafields" : "حقول Metafields المخصصة"}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isEn
              ? "Store typed metadata on products, orders, and customers accessible over /api/v1/public/ext/metafields."
              : "تخزين بيانات مخصصة مضبوطة النوع للمنتجات والطلبات والعملاء وتظهر عبر API الخارجي."}
          </p>
        </div>
        <Button type="button" size="sm" onClick={openCreateModal} className="gap-1.5">
          <PlusIcon className="h-4 w-4" />
          {isEn ? "Add Metafield" : "إضافة حقل مخصص"}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/20 p-2.5">
        <select
          value={ownerTypeFilter}
          onChange={(e) => setOwnerTypeFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
        >
          <option value="">{isEn ? "All Resources" : "كل الموارد"}</option>
          <option value="PRODUCT">{isEn ? "Products (PRODUCT)" : "المنتجات (PRODUCT)"}</option>
          <option value="ORDER">{isEn ? "Orders (ORDER)" : "الطلبات (ORDER)"}</option>
          <option value="CUSTOMER">{isEn ? "Customers (CUSTOMER)" : "العملاء (CUSTOMER)"}</option>
        </select>

        <Input
          value={namespaceFilter}
          onChange={(e) => setNamespaceFilter(e.target.value)}
          placeholder={isEn ? "Filter namespace (e.g. erp)" : "فلترة بالـ namespace مثل erp"}
          className="h-9 w-56 text-xs"
          dir="ltr"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-start text-xs">
          <thead className="border-b border-border bg-muted/40 text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Resource" : "المورد"}</th>
              <th className="px-3 py-2.5 text-start font-medium">Namespace / Key</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Type & Value" : "النوع والقيمة"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Updated" : "آخر تحديث"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Actions" : "إجراءات"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  {isEn ? "Loading…" : "جاري التحميل…"}
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  <CircleStackIcon className="mx-auto mb-2 h-6 w-6 opacity-50" />
                  {isEn
                    ? "No metafields yet — create one to attach custom ERP/logistics fields."
                    : "لا توجد حقول مخصصة بعد — أضف أول حقل لربطه بالمنتجات أو الطلبات أو العملاء."}
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr key={row.id} className="hover:bg-muted/20">
                  <td className="px-3 py-2.5">
                    <Badge variant="outline">{row.ownerType}</Badge>
                    <div dir="ltr" className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {row.ownerId}
                    </div>
                  </td>
                  <td dir="ltr" className="px-3 py-2.5 font-mono text-xs">
                    <span className="text-muted-foreground">{row.namespace}.</span>
                    <span className="font-semibold text-foreground">{row.key}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge variant="secondary" className="mb-1 font-mono text-[10px]">
                      {row.type}
                    </Badge>
                    <div dir="ltr" className="max-w-xs truncate font-mono text-[11px] text-foreground">
                      {typeof row.value === "string" ? row.value : String(row.value ?? "")}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {formatDateTime(row.updatedAt, i18n.language)}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditModal(row)}
                        title={isEn ? "Edit" : "تعديل"}
                      >
                        <PencilSquareIcon className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => void handleDelete(row.id)}
                        title={isEn ? "Delete" : "حذف"}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingItem
                ? (isEn ? "Edit Metafield" : "تعديل حقل مخصص")
                : (isEn ? "Create / Upsert Metafield" : "إضافة أو تحديث حقل مخصص")}
            </DialogTitle>
            <DialogDescription>
              {isEn
                ? "Identifiers allow a-z, 0-9, underscore, dash, and dot."
                : "أسماء namespace و key تقبل الحروف الإنجليزية الصغيرة والأرقام و _ و - و ."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            {!editingItem && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>{isEn ? "Resource Type" : "نوع المورد"}</Label>
                    <select
                      value={ownerType}
                      onChange={(e) => {
                        const next = e.target.value as "PRODUCT" | "ORDER" | "CUSTOMER";
                        setOwnerType(next);
                        setOwnerId("");
                      }}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                    >
                      {OWNER_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>{isEn ? "Select Resource" : "اختر من المتجر"}</Label>
                    <select
                      value={ownerId}
                      onChange={(e) => setOwnerId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                    >
                      <option value="">{isEn ? "Custom ID…" : "إدخال معرّف يدوياً…"}</option>
                      {owners.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label} {o.subtitle ? `(${o.subtitle})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>{isEn ? "Owner ID" : "معرّف المورد (ownerId)"}</Label>
                  <Input
                    dir="ltr"
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    placeholder="cm..."
                    className="font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Namespace</Label>
                    <Input
                      dir="ltr"
                      value={namespace}
                      onChange={(e) => setNamespace(e.target.value)}
                      placeholder="custom"
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Key</Label>
                    <Input
                      dir="ltr"
                      value={keyName}
                      onChange={(e) => setKeyName(e.target.value)}
                      placeholder="warehouse_bin"
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1">
              <Label>{isEn ? "Value Type" : "نوع البيانات"}</Label>
              <select
                value={fieldType}
                onChange={(e) => setFieldType(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
              >
                {METAFIELD_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {isEn ? t.labelEn : t.labelAr} ({t.value})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label>{isEn ? "Value" : "القيمة"}</Label>
              {fieldType === "multi_line_text_field" || fieldType === "json" ? (
                <Textarea
                  dir="ltr"
                  rows={4}
                  value={rawValue}
                  onChange={(e) => setRawValue(e.target.value)}
                  className="font-mono text-xs"
                  placeholder={fieldType === "json" ? '{"shelf":"A1"}' : ""}
                />
              ) : fieldType === "boolean" ? (
                <select
                  value={rawValue === "true" ? "true" : "false"}
                  onChange={(e) => setRawValue(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <Input
                  dir="ltr"
                  value={rawValue}
                  onChange={(e) => setRawValue(e.target.value)}
                  className="font-mono text-xs"
                />
              )}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              {isEn ? "Cancel" : "إلغاء"}
            </Button>
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || (!editingItem && (!ownerId.trim() || !keyName.trim()))}
            >
              {saving ? (isEn ? "Saving…" : "جاري الحفظ…") : (isEn ? "Save" : "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MetafieldsTab;
