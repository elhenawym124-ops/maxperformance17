import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { Plus, RefreshCw, Loader2, X as XMarkIcon, Building2 } from "lucide-react";
import { api, bookingApi, fetchJson, MODAL_CONTENT_CLS, MODAL_INPUT_CLS } from "./shared";

interface InsuranceCompany {
  id: string;
  name: string;
  phone1?: string | null;
  contactName?: string | null;
  isActive?: boolean;
}

export default function InsuranceCompaniesTab() {
  const { t } = useTranslation();
  const [items, setItems] = useState<InsuranceCompany[]>([]);
  const [priceCounts, setPriceCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<InsuranceCompany | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [companies, summary] = await Promise.all([
        fetchJson<InsuranceCompany[]>(bookingApi("insurance-companies")),
        fetchJson<{ insuranceCompanyId: string; count: number }[]>(api("entity-prices/summary")).catch(() => []),
      ]);
      setItems(Array.isArray(companies) ? companies : []);
      const map: Record<string, number> = {};
      (summary || []).forEach((s) => { map[s.insuranceCompanyId] = s.count; });
      setPriceCounts(map);
    } catch (e) {
      if (!silent) toast.error(e instanceof Error ? e.message : t("radiology.insuranceCompanies.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openNew = () => { setModal({ id: "", name: "" }); setName(""); setPhone(""); };

  const save = async () => {
    if (saving) return;
    if (!name.trim()) { toast.error(t("radiology.insuranceCompanies.entityNameError")); return; }
    setSaving(true);
    try {
      if (modal?.id) {
        await fetchJson(bookingApi(`insurance-companies/${modal.id}`), { method: "PUT", body: JSON.stringify({ name: name.trim(), phone1: phone.trim() || undefined }) });
      } else {
        await fetchJson(bookingApi("insurance-companies"), { method: "POST", body: JSON.stringify({ name: name.trim(), phone1: phone.trim() || undefined }) });
      }
      toast.success(modal?.id ? t("radiology.insuranceCompanies.entityUpdated") : t("radiology.insuranceCompanies.entityAdded"));
      setModal(null);
      await load(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("radiology.insuranceCompanies.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (c: InsuranceCompany) => {
    try {
      await fetchJson(bookingApi(`insurance-companies/${c.id}`), { method: "PUT", body: JSON.stringify({ isActive: c.isActive === false }) });
      toast.success(c.isActive === false ? t("radiology.insuranceCompanies.activated") : t("radiology.insuranceCompanies.deactivated"));
      await load(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("radiology.insuranceCompanies.updateFailed"));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{t("radiology.insuranceCompanies.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("radiology.insuranceCompanies.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => load()} className="flex items-center gap-2 px-4 py-2 border dark:border-border rounded-lg text-sm"><RefreshCw className="w-4 h-4" />{t("radiology.refresh")}</button>
          <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary text-sm"><Plus className="w-4 h-4" />{t("radiology.insuranceCompanies.newEntity")}</button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">{t("radiology.insuranceCompanies.noEntities")}</div>
      ) : (
        <div className="bg-card rounded-xl shadow-sm border dark:border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b dark:border-border text-muted-foreground">
                <th className="py-3 px-4 text-right font-medium">{t("radiology.insuranceCompanies.entity")}</th>
                <th className="py-3 px-4 text-right font-medium">{t("radiology.insuranceCompanies.phone")}</th>
                <th className="py-3 px-4 text-right font-medium">{t("radiology.insuranceCompanies.priceCount")}</th>
                <th className="py-3 px-4 text-right font-medium">{t("radiology.insuranceCompanies.status")}</th>
                <th className="py-3 px-4 text-right font-medium">{t("radiology.insuranceCompanies.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map(c => (
                <tr key={c.id} className="border-b dark:border-border last:border-0 hover:bg-muted/50">
                  <td className="py-3 px-4 font-medium"><span className="flex items-center gap-2"><Building2 className="w-4 h-4 text-muted-foreground" />{c.name}</span></td>
                  <td className="py-3 px-4" dir="ltr">{c.phone1 || "…"}</td>
                  <td className="py-3 px-4">{t("radiology.insuranceCompanies.priceCountValue", { count: priceCounts[c.id] ?? 0 })}</td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-xs ${c.isActive === false ? "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive" : "bg-success/10 text-success dark:bg-success/15 dark:text-success"}`}>
                      {c.isActive === false ? t("radiology.insuranceCompanies.inactive") : t("radiology.insuranceCompanies.active")}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      <button onClick={() => { setModal(c); setName(c.name); setPhone(c.phone1 || ""); }} className="px-2 py-1 text-xs bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary rounded-lg">{t("radiology.insuranceCompanies.edit")}</button>
                      <button onClick={() => toggle(c)} className="px-2 py-1 text-xs bg-muted text-foreground dark:bg-muted dark:text-muted-foreground rounded-lg">{c.isActive === false ? t("radiology.insuranceCompanies.activate") : t("radiology.insuranceCompanies.deactivate")}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center" onClick={() => !saving && setModal(null)}>
          <div className={MODAL_CONTENT_CLS} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">{modal.id ? t("radiology.insuranceCompanies.editEntity") : t("radiology.insuranceCompanies.newEntityModal")}</h3>
              <button onClick={() => !saving && setModal(null)} className="p-1 hover:bg-muted rounded-lg"><XMarkIcon className="w-5 h-5" /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">{t("radiology.insuranceCompanies.entityNameRequired")}</label>
                <input className={MODAL_INPUT_CLS} value={name} onChange={e => setName(e.target.value)} placeholder={t("radiology.insuranceCompanies.namePlaceholder")} />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">{t("radiology.insuranceCompanies.phone")}</label>
                <input className={MODAL_INPUT_CLS} value={phone} onChange={e => setPhone(e.target.value)} placeholder={t("radiology.insuranceCompanies.phonePlaceholder")} />
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setModal(null)} disabled={saving} className="px-4 py-2 text-foreground border rounded-lg disabled:opacity-50">{t("radiology.cancel")}</button>
              <button onClick={save} disabled={saving} className="px-4 py-2 bg-primary text-white rounded-lg disabled:opacity-50 flex items-center gap-2">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}{t("radiology.save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
