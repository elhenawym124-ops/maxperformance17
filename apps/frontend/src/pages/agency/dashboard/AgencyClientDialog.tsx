import React from "react";
import { ChevronDown, Layers } from "lucide-react";
import { apiClient } from "../../../services/apiClient";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Textarea } from "../../../components/ui/textarea";
import { AgencyClient, AgencyTeamMember, HybridType, PricingModel } from "./types";
import { calculateClientStatement } from "./invoiceCalculations";
import { formatNumber } from "./money";
import { AgencyClientAdAccountLinker } from "./AgencyClientAdAccountLinker";
import { isValidAdAccountIdInput } from "./agencyAdAccountLink";

interface AgencyClientDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingClient: AgencyClient | null;
  clientForm: {
    name: string;
    contactPerson: string;
    email: string;
    phone: string;
    pricingModel: PricingModel;
    baseRetainer: number;
    pricingRate: number;
    feePerOrder: number;
    feePerItem: number;
    hybridType: HybridType;
    monthlyBudget: number;
    currentSpend: number;
    monthlySales: number;
    monthlyOrders: number;
    monthlyUnits: number;
    isOffPlatform: boolean;
    adAccountId: string;
    status: "active" | "lead" | "paused" | "completed";
    ownerId: string;
    ownerName: string;
    targetRoas: number;
    targetCpa: number;
    acquisitionSource?: string;
    notes: string;
    blueprintId?: string;
    autoRunAudit?: boolean;
  };
  onFormChange: (data: any) => void;
  onSave: () => void;
  currency: string;
  selectedMonth: string;
  teamMembers?: AgencyTeamMember[];
}

/** تسميات قصيرة عربية — بدون أرقام ولا أقواس إنجليزية. */
const MODEL_OPTIONS: Array<{ value: PricingModel; label: string; hint: string }> = [
  { value: "RETAINER", label: "اشتراك شهري ثابت", hint: "مبلغ مقطوع شهرياً بغض النظر عن الإنفاق أو المبيعات." },
  { value: "PERCENT_SPEND", label: "نسبة من الإنفاق الإعلاني", hint: "نسبة من إجمالي ما تم صرفه على الإعلانات خلال الشهر." },
  { value: "PERCENT_SALES", label: "نسبة من المبيعات", hint: "نسبة من إيراد المبيعات المحققة خلال الشهر." },
  { value: "FIXED_ORDER", label: "مبلغ لكل أوردر", hint: "مبلغ ثابت لكل طلب مكتمل." },
  { value: "FIXED_ITEM", label: "مبلغ لكل قطعة", hint: "مبلغ ثابت لكل وحدة أو قطعة مباعة." },
  { value: "HYBRID", label: "ثابت + عمولة أداء", hint: "اشتراك شهري أساسي يُضاف إليه عمولة على الإنفاق أو المبيعات أو الأوردرات." },
];

const HYBRID_OPTIONS: Array<{ value: HybridType; label: string }> = [
  { value: "PERCENT_SPEND", label: "نسبة من الإنفاق" },
  { value: "PERCENT_SALES", label: "نسبة من المبيعات" },
  { value: "FIXED_ORDER", label: "مبلغ لكل أوردر" },
];

export const AgencyClientDialog: React.FC<AgencyClientDialogProps> = ({
  open,
  onOpenChange,
  editingClient,
  clientForm,
  onFormChange,
  onSave,
  currency,
  selectedMonth,
  teamMembers = [],
}) => {
  const [nameTouched, setNameTouched] = React.useState(false);
  const [blueprints, setBlueprints] = React.useState<Array<{ id: string; name: string; version: number }>>([]);

  React.useEffect(() => {
    if (open) {
      setNameTouched(false);
      if (!editingClient) {
        apiClient
          .get<{ success: boolean; data: Array<{ id: string; name: string; version: number }> }>("/agency/blueprints")
          .then((res) => {
            if (Array.isArray(res.data?.data)) setBlueprints(res.data.data);
          })
          .catch(() => {});
      }
    }
  }, [open, editingClient]);

  const nameMissing = !clientForm.name.trim();
  const adAccountInvalid = !isValidAdAccountIdInput(clientForm.adAccountId);
  const option = MODEL_OPTIONS.find((o) => o.value === clientForm.pricingModel) ?? MODEL_OPTIONS[0]!;

  /** معاينة الفاتورة بنفس دالة حساب الفواتير — بدون منطق موازي. */
  const preview = React.useMemo(() => {
    const draft: AgencyClient = {
      id: editingClient?.id || "__preview__",
      name: clientForm.name || "عميل جديد",
      pricingModel: clientForm.pricingModel,
      pricingRate: clientForm.pricingRate || 0,
      baseRetainer: clientForm.baseRetainer || 0,
      feePerOrder: clientForm.feePerOrder || 0,
      feePerItem: clientForm.feePerItem || 0,
      hybridType: clientForm.hybridType,
      monthlyBudget: clientForm.monthlyBudget || 0,
      currentSpend: editingClient?.currentSpend ?? 0,
      monthlySales: editingClient?.monthlySales ?? 0,
      monthlyOrders: editingClient?.monthlyOrders ?? 0,
      monthlyUnits: editingClient?.monthlyUnits ?? 0,
      monthlyLogs: editingClient?.monthlyLogs,
      extraServices: editingClient?.extraServices,
      status: (clientForm.status || "active") as AgencyClient["status"],
      isOffPlatform: clientForm.isOffPlatform,
      createdAt: editingClient?.createdAt || new Date().toISOString(),
    };
    return calculateClientStatement(draft, selectedMonth, currency);
  }, [clientForm, editingClient, selectedMonth, currency]);

  // صيغة حسابية LTR بحتة (أرقام ورموز فقط) عشان السطر مايتقلبش في RTL.
  const formula = React.useMemo(() => {
    const { spend, sales, orders, units } = preview.performance;
    const rate = clientForm.pricingRate || 0;
    const retainer = formatNumber(clientForm.baseRetainer || 0);
    switch (clientForm.pricingModel) {
      case "PERCENT_SPEND":
        return `${rate}% × ${formatNumber(spend)}`;
      case "PERCENT_SALES":
        return `${rate}% × ${formatNumber(sales)}`;
      case "FIXED_ORDER":
        return `${formatNumber(clientForm.feePerOrder || 0)} × ${formatNumber(orders)}`;
      case "FIXED_ITEM":
        return `${formatNumber(clientForm.feePerItem || 0)} × ${formatNumber(units)}`;
      case "HYBRID":
        return clientForm.hybridType === "FIXED_ORDER"
          ? `${retainer} + ${formatNumber(clientForm.feePerOrder || 0)} × ${formatNumber(orders)}`
          : `${retainer} + ${rate}% × ${formatNumber(clientForm.hybridType === "PERCENT_SALES" ? sales : spend)}`;
      default:
        return retainer;
    }
  }, [clientForm, preview]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-xl" dir="rtl">
        <DialogHeader className="shrink-0 border-b border-border/70 p-4 pe-12 sm:p-5 sm:pe-12">
          <DialogTitle className="text-base font-bold text-foreground sm:text-lg">
            {editingClient ? "تعديل بيانات العميل" : "عميل وكالة جديد"}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs sm:p-5">
          {/* بيانات العميل */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="client-name" className="text-[12px] font-bold">
                اسم العميل أو العلامة التجارية
              </Label>
              <Input
                id="client-name"
                className={`mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px] ${nameTouched && nameMissing ? "border-destructive" : ""}`}
                placeholder="براند قمة الأناقة"
                value={clientForm.name}
                onBlur={() => setNameTouched(true)}
                onChange={(e) => onFormChange({ ...clientForm, name: e.target.value })}
              />
              {nameTouched && nameMissing && (
                <p className="mt-1 text-[12px] font-semibold text-destructive">الاسم مطلوب</p>
              )}
            </div>
            <div>
              <Label htmlFor="client-contact" className="text-[12px] font-bold">
                الشخص المسؤول
              </Label>
              <Input
                id="client-contact"
                className="mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px]"
                placeholder="أحمد ممدوح"
                value={clientForm.contactPerson}
                onChange={(e) => onFormChange({ ...clientForm, contactPerson: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="client-phone" className="text-[12px] font-bold">
                الهاتف / واتساب
              </Label>
              <Input
                id="client-phone"
                className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                dir="ltr"
                inputMode="tel"
                placeholder="01012345678"
                value={clientForm.phone}
                onChange={(e) => onFormChange({ ...clientForm, phone: e.target.value })}
              />
            </div>
          </div>

          {/* التسعير + المعاينة */}
          <div className="space-y-3 rounded-lg bg-primary/5 p-3.5">
            <div>
              <Label className="text-[12px] font-bold text-primary">نموذج التسعير</Label>
              <Select
                value={clientForm.pricingModel}
                onValueChange={(value) =>
                  onFormChange({ ...clientForm, pricingModel: value as PricingModel })
                }
              >
                <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODEL_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{option.hint}</p>
            </div>

            {clientForm.pricingModel === "RETAINER" && (
              <div>
                <Label htmlFor="client-retainer" className="text-[12px] font-bold">
                  الاشتراك الشهري ({currency})
                </Label>
                <Input
                  id="client-retainer"
                  className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                  type="number"
                  inputMode="decimal"
                  placeholder="0"
                  value={clientForm.baseRetainer || ""}
                  onChange={(e) => onFormChange({ ...clientForm, baseRetainer: Number(e.target.value) })}
                />
              </div>
            )}

            {(clientForm.pricingModel === "PERCENT_SPEND" ||
              clientForm.pricingModel === "PERCENT_SALES") && (
              <div>
                <Label htmlFor="client-rate" className="text-[12px] font-bold">
                  النسبة (%)
                </Label>
                <Input
                  id="client-rate"
                  className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                  type="number"
                  inputMode="decimal"
                  placeholder="0"
                  value={clientForm.pricingRate || ""}
                  onChange={(e) => onFormChange({ ...clientForm, pricingRate: Number(e.target.value) })}
                />
              </div>
            )}

            {clientForm.pricingModel === "FIXED_ORDER" && (
              <div>
                <Label htmlFor="client-per-order" className="text-[12px] font-bold">
                  المبلغ لكل أوردر ({currency})
                </Label>
                <Input
                  id="client-per-order"
                  className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                  type="number"
                  inputMode="decimal"
                  placeholder="0"
                  value={clientForm.feePerOrder || ""}
                  onChange={(e) => onFormChange({ ...clientForm, feePerOrder: Number(e.target.value) })}
                />
              </div>
            )}

            {clientForm.pricingModel === "FIXED_ITEM" && (
              <div>
                <Label htmlFor="client-per-item" className="text-[12px] font-bold">
                  المبلغ لكل قطعة ({currency})
                </Label>
                <Input
                  id="client-per-item"
                  className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                  type="number"
                  inputMode="decimal"
                  placeholder="0"
                  value={clientForm.feePerItem || ""}
                  onChange={(e) => onFormChange({ ...clientForm, feePerItem: Number(e.target.value) })}
                />
              </div>
            )}

            {clientForm.pricingModel === "HYBRID" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="client-base" className="text-[12px] font-bold">
                    الاشتراك الثابت ({currency})
                  </Label>
                  <Input
                    id="client-base"
                    className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                    type="number"
                    inputMode="decimal"
                    placeholder="0"
                    value={clientForm.baseRetainer || ""}
                    onChange={(e) => onFormChange({ ...clientForm, baseRetainer: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label className="text-[12px] font-bold">العمولة على</Label>
                  <Select
                    value={clientForm.hybridType}
                    onValueChange={(value) =>
                      onFormChange({ ...clientForm, hybridType: value as HybridType })
                    }
                  >
                    <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {HYBRID_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  {clientForm.hybridType === "FIXED_ORDER" ? (
                    <>
                      <Label htmlFor="client-hybrid-order" className="text-[12px] font-bold">
                        المبلغ لكل أوردر ({currency})
                      </Label>
                      <Input
                        id="client-hybrid-order"
                        className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                        type="number"
                        inputMode="decimal"
                        placeholder="0"
                        value={clientForm.feePerOrder || ""}
                        onChange={(e) => onFormChange({ ...clientForm, feePerOrder: Number(e.target.value) })}
                      />
                    </>
                  ) : (
                    <>
                      <Label htmlFor="client-hybrid-rate" className="text-[12px] font-bold">
                        نسبة العمولة (%)
                      </Label>
                      <Input
                        id="client-hybrid-rate"
                        className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                        type="number"
                        inputMode="decimal"
                        placeholder="0"
                        value={clientForm.pricingRate || ""}
                        onChange={(e) => onFormChange({ ...clientForm, pricingRate: Number(e.target.value) })}
                      />
                    </>
                  )}
                </div>
              </div>
            )}

            {/* المعاينة الحية */}
            <div className="flex items-end justify-between gap-3 border-t border-primary/15 pt-3">
              <div className="min-w-0">
                <p className="text-[12px] text-muted-foreground">الفاتورة المتوقعة هذا الشهر</p>
                {preview.totalAmount > 0 && (
                  <p className="mt-0.5 truncate text-[12px] text-muted-foreground/80" dir="ltr">
                    {formula}
                  </p>
                )}
              </div>
              <p className="shrink-0 text-[18px] font-bold tabular-nums" dir="ltr">
                {preview.totalAmount > 0 ? (
                  <>
                    {formatNumber(preview.totalAmount)}
                    <span className="ms-1 font-sans text-[12px] font-normal text-muted-foreground">
                      {currency}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </p>
            </div>
          </div>

          {/* التتبع */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="client-budget" className="text-[12px] font-bold">
                ميزانية الإعلانات الشهرية ({currency})
              </Label>
              <Input
                id="client-budget"
                className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                type="number"
                inputMode="decimal"
                placeholder="0"
                value={clientForm.monthlyBudget || ""}
                onChange={(e) => onFormChange({ ...clientForm, monthlyBudget: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label className="text-[12px] font-bold">حالة العميل</Label>
              <Select
                value={clientForm.status}
                onValueChange={(value) =>
                  onFormChange({ ...clientForm, status: value as "active" | "lead" | "paused" | "completed" })
                }
              >
                <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">نشط</SelectItem>
                  <SelectItem value="lead">محتمل</SelectItem>
                  <SelectItem value="paused">متوقف</SelectItem>
                  <SelectItem value="completed">مكتمل</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <AgencyClientAdAccountLinker
            value={clientForm.adAccountId}
            onChange={(adAccountId) =>
              onFormChange({ ...clientForm, adAccountId })
            }
          />

          <label className="flex cursor-pointer items-start gap-2.5 text-[12px]">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm accent-primary"
              checked={clientForm.isOffPlatform}
              onChange={(e) => onFormChange({ ...clientForm, isOffPlatform: e.target.checked })}
            />
            <span className="font-semibold text-foreground/80">
              العميل خارج المنصة — أرقام الإنفاق والمبيعات تُدخل يدوياً شهرياً
            </span>
          </label>

          {/* تفاصيل متقدمة */}
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground">
              <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
              تفاصيل متقدمة
            </summary>
            <div className="mt-3 space-y-3">
              <div>
                <Label htmlFor="client-owner" className="text-[12px] font-bold">
                  المسؤول عن العميل
                </Label>
                <Select
                  value={clientForm.ownerId || "__none__"}
                  onValueChange={(value: string | null) => {
                    const next = value || "__none__";
                    const member = teamMembers.find((m) => m.id === next);
                    onFormChange({
                      ...clientForm,
                      ownerId: next === "__none__" ? "" : next,
                      ownerName: member?.name || "",
                    });
                  }}
                >
                  <SelectTrigger id="client-owner" className="mt-1 h-10 w-full text-[13px] sm:h-9">
                    <SelectValue placeholder="اختر من فريق الوكالة" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">بدون مسؤول</SelectItem>
                    {teamMembers.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="client-target-roas" className="text-[12px] font-bold">
                    هدف ROAS
                  </Label>
                  <Input
                    id="client-target-roas"
                    type="number"
                    min={0}
                    step="0.1"
                    className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                    value={clientForm.targetRoas || ""}
                    onChange={(e) => onFormChange({ ...clientForm, targetRoas: Number(e.target.value) || 0 })}
                  />
                </div>
                <div>
                  <Label htmlFor="client-target-cpa" className="text-[12px] font-bold">
                    هدف تكلفة الطلب
                  </Label>
                  <Input
                    id="client-target-cpa"
                    type="number"
                    min={0}
                    step="1"
                    className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                    value={clientForm.targetCpa || ""}
                    onChange={(e) => onFormChange({ ...clientForm, targetCpa: Number(e.target.value) || 0 })}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="client-acquisition-source" className="text-[12px] font-bold">
                  مصدر العميل
                </Label>
                <Input
                  id="client-acquisition-source"
                  className="mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px]"
                  placeholder="مثال: إحالة، فيسبوك، واتساب، موقع، إعلانات..."
                  value={clientForm.acquisitionSource || ""}
                  onChange={(e) => onFormChange({ ...clientForm, acquisitionSource: e.target.value })}
                />
              </div>

              <div>
                <Label htmlFor="client-notes" className="text-[12px] font-bold">
                  ملاحظات العقد
                </Label>
                <Textarea
                  id="client-notes"
                  className="mt-1 rounded-lg text-base sm:text-[13px]"
                  placeholder="بنود استثنائية أو شروط دفع…"
                  rows={2}
                  value={clientForm.notes}
                  onChange={(e) => onFormChange({ ...clientForm, notes: e.target.value })}
                />
              </div>
            </div>
          </details>

          {!editingClient && (
            <div className="space-y-2.5 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-bold text-primary">
                <Layers className="size-4 shrink-0" />
                <span>التجهيز التلقائي عند الإنشاء (قالب الوكالة + فحص 30 يوم)</span>
              </div>
              <div>
                <Label className="text-[11px] font-bold text-muted-foreground">
                  تطبيق قالب وكالة (Playbook) بضغطة زر
                </Label>
                <Select
                  value={clientForm.blueprintId || "__none__"}
                  onValueChange={(value) =>
                    onFormChange({
                      ...clientForm,
                      blueprintId: value === "__none__" ? "" : value,
                    })
                  }
                >
                  <SelectTrigger className="mt-1 h-9 w-full bg-card text-[12px]">
                    <SelectValue placeholder="بدون قالب — تجهيز يدوي لاحقاً" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">بدون قالب (تجهيز يدوي لاحقاً)</SelectItem>
                    {blueprints.map((bp) => (
                      <SelectItem key={bp.id} value={bp.id}>
                        {bp.name} (v{bp.version})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-foreground">
                <input
                  type="checkbox"
                  checked={Boolean(clientForm.autoRunAudit)}
                  onChange={(e) =>
                    onFormChange({ ...clientForm, autoRunAudit: e.target.checked })
                  }
                />
                <span>تشغيل فحص ميتا الأولي (آخر 30 يوم) تلقائياً بعد الحفظ</span>
              </label>
            </div>
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 p-3.5 sm:flex-row sm:justify-start sm:p-4">
          <Button
            type="button"
            onClick={onSave}
            disabled={nameMissing || adAccountInvalid}
            className="h-11 w-full text-[13px] font-bold sm:h-9 sm:w-auto"
          >
            {editingClient ? "حفظ التعديلات" : "حفظ العميل"}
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
