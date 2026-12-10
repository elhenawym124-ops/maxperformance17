import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { apiClient } from "../../../services/apiClient";
import { AGENCY_CURRENCY } from "./useAgencyClientDetail";
import { formatNumber } from "../dashboard/money";
import { AgencyClient, AgencyService } from "../dashboard/types";

interface Props {
  currency?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: AgencyClient;
  onSaved: () => void | Promise<void>;
}

const BILLING_LABEL: Record<string, string> = {
  MONTHLY: "شهري",
  ONE_TIME: "مرة واحدة",
  PERCENT: "نسبة",
};

/** اختيار خدمات العميل من كتالوج الوكالة + إضافة خدمة جديدة للكتالوج. */
export const AgencyClientServicesDialog: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  open,
  onOpenChange,
  client,
  onSaved,
}) => {
  const [catalog, setCatalog] = React.useState<AgencyService[]>([]);
  const [selected, setSelected] = React.useState<Record<string, number>>({});
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newPrice, setNewPrice] = React.useState(0);
  const [newBilling, setNewBilling] = React.useState("MONTHLY");

  const load = React.useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get("/agency/services", { _skipErrorToast: true } as any);
      if (res.data?.success && Array.isArray(res.data.data)) setCatalog(res.data.data);
    } catch {
      setCatalog([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    load();
    const initial: Record<string, number> = {};
    (client.services || []).forEach((s) => {
      initial[s.serviceId] = Number(s.price) || 0;
    });
    setSelected(initial);
    setNewName("");
    setNewPrice(0);
    setNewBilling("MONTHLY");
  }, [open, client, load]);

  const toggle = (service: AgencyService) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[service.id] !== undefined) delete next[service.id];
      else next[service.id] = Number(service.price) || 0;
      return next;
    });
  };

  const addToCatalog = async () => {
    if (!newName.trim()) {
      toast.error("اسم الخدمة مطلوب");
      return;
    }
    try {
      const res = await apiClient.post("/agency/services", {
        name: newName.trim(),
        price: Number(newPrice) || 0,
        billing: newBilling,
      });
      if (res.data?.success && res.data.data) {
        const created: AgencyService = res.data.data;
        setCatalog((prev) => [created, ...prev]);
        setSelected((prev) => ({ ...prev, [created.id]: Number(created.price) || 0 }));
        setNewName("");
        setNewPrice(0);
        toast.success("تم إضافة الخدمة للكتالوج");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل إضافة الخدمة");
    }
  };

  const removeFromCatalog = async (service: AgencyService) => {
    if (
      !window.confirm(
        `أرشفة "${service.name}" من كتالوج الخدمات؟\nهتتشال من كل العملاء المشتركين فيها وتتحذف نهائيًا بعد 30 يوم.`,
      )
    )
      return;
    try {
      const res = await apiClient.delete(`/agency/services/${service.id}`);
      if (res.data?.success) {
        setCatalog((prev) => prev.filter((s) => s.id !== service.id));
        setSelected((prev) => {
          const next = { ...prev };
          delete next[service.id];
          return next;
        });
        toast.success(res.data?.message || "تمت أرشفة الخدمة");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل أرشفة الخدمة");
    }
  };

  const save = async () => {
    try {
      setSaving(true);
      const services = Object.entries(selected).map(([serviceId, price]) => ({ serviceId, price }));
      const res = await apiClient.put(`/agency/clients/${client.id}/services`, { services });
      if (res.data?.success) {
        toast.success("تم تحديث خدمات العميل");
        await onSaved();
        onOpenChange(false);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "فشل تحديث الخدمات");
    } finally {
      setSaving(false);
    }
  };

  const monthlyTotal = catalog
    .filter((s) => selected[s.id] !== undefined && s.billing !== "ONE_TIME")
    .reduce((sum, s) => sum + (Number(selected[s.id]) || 0), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-lg" dir="rtl">
        <DialogHeader className="shrink-0 border-b border-border/70 p-4 pe-12 sm:p-5 sm:pe-12">
          <DialogTitle className="text-[15px] font-bold">خدمات العميل</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <p className="text-[12px] text-muted-foreground">جاري التحميل…</p>
          ) : catalog.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-5 text-center text-[12px] text-muted-foreground">
              الكتالوج فاضي — ضيف أول خدمة تحت
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70">
              {catalog.map((service) => {
                const active = selected[service.id] !== undefined;
                return (
                  <div key={service.id} className="flex items-center gap-2 px-3 py-2">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 cursor-pointer accent-primary"
                      checked={active}
                      onChange={() => toggle(service)}
                      aria-label={`تفعيل ${service.name}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-foreground">{service.name}</p>
                      <p className="text-[12px] text-muted-foreground">
                        {BILLING_LABEL[service.billing] || service.billing}
                      </p>
                    </div>
                    <Input
                      type="number"
                      inputMode="decimal"
                      className="h-8 w-24 shrink-0 rounded-lg text-base tabular-nums sm:text-[12px]"
                      value={active ? selected[service.id] : ""}
                      disabled={!active}
                      onChange={(e) =>
                        setSelected((prev) => ({ ...prev, [service.id]: Number(e.target.value) }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => removeFromCatalog(service)}
                      className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-destructive"
                      aria-label={`حذف ${service.name} من الكتالوج`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* خدمة جديدة */}
          <div className="space-y-2 rounded-lg bg-muted/30 p-3">
            <p className="text-[12px] font-bold text-foreground">خدمة جديدة في الكتالوج</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_100px_auto]">
              <Input
                className="h-9 rounded-lg text-base sm:text-[13px]"
                placeholder="اسم الخدمة (مثال: إدارة إعلانات)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <Input
                type="number"
                inputMode="decimal"
                className="h-9 rounded-lg text-base tabular-nums sm:text-[13px]"
                placeholder={currency}
                value={newPrice || ""}
                onChange={(e) => setNewPrice(Number(e.target.value))}
              />
              <Select value={newBilling} onValueChange={(v) => setNewBilling(v || "MONTHLY")}>
                <SelectTrigger className="h-9 w-full rounded-lg bg-card text-[12px] font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MONTHLY">شهري</SelectItem>
                  <SelectItem value="ONE_TIME">مرة واحدة</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-[12px] font-semibold"
              onClick={addToCatalog}
            >
              <Plus className="me-1 size-3.5" />
              إضافة للكتالوج
            </Button>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-primary/5 px-3 py-2 text-[12px]">
            <span className="text-muted-foreground">إجمالي الخدمات الشهرية</span>
            <span className="tabular-nums font-bold text-foreground">
              {formatNumber(monthlyTotal)} {currency}
            </span>
          </div>
        </div>

        <DialogFooter className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 p-3.5 sm:flex-row sm:justify-start sm:p-4">
          <Button
            type="button"
            onClick={save}
            disabled={saving}
            className="h-11 w-full text-[13px] font-bold sm:h-9 sm:w-auto"
          >
            {saving ? "جاري الحفظ…" : "حفظ الخدمات"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-11 w-full text-[13px] font-semibold sm:h-9 sm:w-auto"
          >
            إلغاء
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
