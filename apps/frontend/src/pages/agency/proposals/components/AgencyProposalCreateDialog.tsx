import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";
import { Label } from "../../../../components/ui/label";
import { apiClient } from "../../../../services/apiClient";
import { AgencyProposal } from "../types";

interface AgencyProposalCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: AgencyProposal[];
  onCreated: () => void;
}

/**
 * A proposal starts from an existing plan (the agency's proven playbook),
 * never from a blank form. The client fields are the only new inputs.
 */
export const AgencyProposalCreateDialog: React.FC<AgencyProposalCreateDialogProps> = ({
  open,
  onOpenChange,
  templates,
  onCreated,
}) => {
  const [clientName, setClientName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (open) {
      setTemplateId(templates[0]?.id || "");
      setClientName("");
      setContactPerson("");
      setPhone("");
    }
  }, [open, templates]);

  const createFromTemplate = async () => {
    const template = templates.find((item) => item.id === templateId);
    if (!clientName.trim()) {
      toast.error("اكتب اسم العميل");
      return;
    }
    if (!template) {
      toast.error("اختر خطة نموذجية");
      return;
    }
    try {
      setSaving(true);
      const { id, shareToken, slug, createdAt, updatedAt, viewsCount, lastViewedAt, acceptedAt, acceptedPackageId, acceptanceNotes, acceptorContact, ...body } =
        template;
      const res = await apiClient.post<{ success: boolean; message?: string }>(
        "/agency/proposals",
        {
          ...body,
          clientName: clientName.trim(),
          title: `${template.title.split("—")[0]?.trim() || "خطة نمو"} — ${clientName.trim()}`,
          contactPerson: contactPerson.trim() || template.contactPerson,
          phone: phone.trim() || template.phone,
          status: "DRAFT",
        },
      );
      if (res.data?.success) {
        toast.success("تم إنشاء مسودة الخطة — عدّلها ثم أرسلها للعميل");
        onCreated();
        onOpenChange(false);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل إنشاء الخطة");
    } finally {
      setSaving(false);
    }
  };

  const seedCodeTreps = async () => {
    try {
      setSeeding(true);
      const res = await apiClient.post<{ success: boolean; message?: string }>(
        "/agency/proposals/seed-codetreps",
      );
      if (res.data?.success) {
        toast.success(res.data.message || "تم توليد الخطة الجاهزة");
        onCreated();
        onOpenChange(false);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل توليد الخطة الجاهزة");
    } finally {
      setSeeding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-2xl p-0 overflow-hidden" dir="rtl">
        <DialogHeader className="px-5 py-4 border-b border-border/60">
          <DialogTitle className="text-base font-black">خطة نمو جديدة</DialogTitle>
        </DialogHeader>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="proposal-client" className="text-xs font-bold">
              اسم العميل
            </Label>
            <Input
              id="proposal-client"
              value={clientName}
              onChange={(event) => setClientName(event.target.value)}
              placeholder="أكاديمية النخبة"
              className="h-10"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="proposal-contact" className="text-xs font-bold">
                مسؤول التواصل
              </Label>
              <Input
                id="proposal-contact"
                value={contactPerson}
                onChange={(event) => setContactPerson(event.target.value)}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="proposal-phone" className="text-xs font-bold">
                واتساب
              </Label>
              <Input
                id="proposal-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="01xxxxxxxxx"
                dir="ltr"
                className="h-10 font-mono"
              />
            </div>
          </div>

          {templates.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">الخطة النموذجية</Label>
              <div className="rounded-xl border border-border/70 divide-y divide-border/60 max-h-40 overflow-y-auto">
                {templates.map((template) => (
                  <label
                    key={template.id}
                    className={`flex items-center gap-2.5 px-3 py-2.5 cursor-pointer transition-colors ${
                      templateId === template.id ? "bg-primary/5" : "hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="radio"
                      name="proposal-template"
                      value={template.id}
                      checked={templateId === template.id}
                      onChange={() => setTemplateId(template.id)}
                      className="accent-primary size-3.5"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-bold truncate">{template.clientName}</span>
                      <span className="block text-[11px] text-muted-foreground truncate">
                        {template.industry}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
            <Button
              onClick={createFromTemplate}
              disabled={saving || templates.length === 0}
              className="w-full sm:flex-1 h-10 font-black text-xs active:scale-[0.97]"
            >
              {saving ? <Loader2 className="size-4 ms-1 animate-spin" /> : <Plus className="size-4 ms-1" />}
              إنشاء مسودة من النموذج
            </Button>
            <Button
              variant="outline"
              onClick={seedCodeTreps}
              disabled={seeding}
              className="w-full sm:w-auto h-10 font-bold text-xs"
            >
              {seeding ? <Loader2 className="size-4 ms-1 animate-spin" /> : <Sparkles className="size-4 ms-1" />}
              قالب CodeTreps
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
