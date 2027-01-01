import React, { useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { apiClient } from "../../../services/apiClient";
import type { AgencyClient } from "./types";

type CredentialType = "META_ACCESS_TOKEN" | "PASSWORD";

export interface VaultRequest {
  id: string;
  clientId: string | null;
  clientName: string | null;
  label: string;
  credentialType: string;
  credentialTypeLabel?: string;
  reason?: string | null;
}

interface AgencyVaultFormProps {
  clients: AgencyClient[];
  /** What an agent asked for, when the form answers it. */
  request: VaultRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

export const AgencyVaultForm: React.FC<AgencyVaultFormProps> = ({ clients, request, onClose, onSaved }) => {
  const [label, setLabel] = useState(request?.label || "");
  const [credentialType, setCredentialType] = useState<CredentialType>(
    request?.credentialType === "PASSWORD" ? "PASSWORD" : "META_ACCESS_TOKEN",
  );
  const [username, setUsername] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [scopeClientId, setScopeClientId] = useState(request?.clientId || "__AGENCY__");
  const [secret, setSecret] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const isPassword = credentialType === "PASSWORD";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!label.trim()) {
      toast.error("اكتب الاسم الأول");
      return;
    }
    if (secret.trim().length < 4) {
      toast.error(isPassword ? "كلمة السر أقل من 4 حروف" : "الصق التوكن الأول");
      return;
    }

    const selectedClient =
      scopeClientId && scopeClientId !== "__AGENCY__"
        ? clients.find((c) => c.id === scopeClientId) || null
        : null;

    try {
      setSubmitting(true);
      const res = await apiClient.post("/agency/vault", {
        label: label.trim(),
        credentialType,
        secret: isPassword ? secret : secret.trim(),
        username: isPassword ? username.trim() || null : null,
        targetUrl: isPassword ? targetUrl.trim() || null : null,
        clientId: selectedClient ? selectedClient.id : null,
        clientName: selectedClient ? selectedClient.name : null,
        expiresAt: !isPassword && expiresAt ? new Date(expiresAt).toISOString() : null,
        requestId: request?.id || null,
      });
      if (res?.data?.success) {
        toast.success(isPassword ? "اتحفظت كلمة السر" : "اتحفظ التوكن في الخزنة");
        onSaved();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر الحفظ في الخزنة");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-4 space-y-3 rounded-lg border border-primary/30 bg-background p-3.5"
    >
      <div className="flex items-center gap-2 text-[12px] font-bold text-primary">
        <Lock className="size-3.5" aria-hidden="true" />
        <span>
          {isPassword ? "كلمة سر" : "توكن Meta"}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="vault-type" className="text-[12px] font-bold">
            النوع
          </Label>
          <Select value={credentialType} onValueChange={(v) => setCredentialType(v as CredentialType)}>
            <SelectTrigger id="vault-type" className="h-9 bg-card text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="META_ACCESS_TOKEN">توكن Meta</SelectItem>
              <SelectItem value="PASSWORD">كلمة سر</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="vault-label" className="text-[12px] font-bold">
            الاسم المرجعي
          </Label>
          <Input
            id="vault-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={isPassword ? "مثال: لوحة موقع العميل" : "مثال: توكن BM الخاص بالوكالة"}
            className="h-9 bg-card text-[12px]"
            maxLength={120}
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="vault-scope" className="text-[12px] font-bold">
            نطاق الاستخدام
          </Label>
          <Select value={scopeClientId} onValueChange={setScopeClientId}>
            <SelectTrigger id="vault-scope" className="h-9 bg-card text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__AGENCY__">للوكالة كلها (عام)</SelectItem>
              {clients.map((cl) => (
                <SelectItem key={cl.id} value={cl.id}>
                  عميل: {cl.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isPassword ? (
          <>
            <div className="space-y-1">
              <Label htmlFor="vault-username" className="text-[12px] font-bold">
                اسم المستخدم (اختياري)
              </Label>
              <Input
                id="vault-username"
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="h-9 bg-card text-[12px]"
                maxLength={160}
                dir="ltr"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="vault-url" className="text-[12px] font-bold">
                رابط الموقع (اختياري)
              </Label>
              <Input
                id="vault-url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://"
                className="h-9 bg-card text-[12px]"
                maxLength={300}
                dir="ltr"
              />
            </div>
          </>
        ) : (
          <div className="space-y-1">
            <Label htmlFor="vault-expires" className="text-[12px] font-bold">
              تاريخ انتهاء الصلاحية (اختياري)
            </Label>
            <Input
              id="vault-expires"
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="h-9 bg-card text-[12px]"
            />
          </div>
        )}

        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="vault-secret" className="text-[12px] font-bold">
            {isPassword ? "كلمة السر" : "التوكن"}
          </Label>
          <Input
            id="vault-secret"
            type="password"
            autoComplete="new-password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={isPassword ? undefined : "EAA…"}
            className="h-9 bg-card font-mono text-[12px]"
            dir="ltr"
            required
          />
          <p className="text-[11px] text-muted-foreground">
            {isPassword ? "بتظهر لمالك الشركة أو مديرها العام بس." : "مش هيظهر كامل تاني بعد الحفظ."}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose} className="h-8 text-[12px]">
          إلغاء
        </Button>
        <Button type="submit" size="sm" disabled={submitting} className="h-8 gap-1.5 text-[12px] font-bold">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          {submitting ? "جارٍ الحفظ…" : "حفظ"}
        </Button>
      </div>
    </form>
  );
};
