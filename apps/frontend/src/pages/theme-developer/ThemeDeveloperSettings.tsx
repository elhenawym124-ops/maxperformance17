import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperProfile,
} from "../../services/themeMarketplaceService";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

export default function ThemeDeveloperSettings() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ThemeDeveloperProfile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [slug, setSlug] = useState("");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    themeMarketplaceService
      .getDeveloperProfile()
      .then((data) => {
        setProfile(data);
        if (data) {
          setDisplayName(data.displayName);
          setSlug(data.slug);
          setBio(data.bio);
          setWebsite(data.website);
          setSupportEmail(data.supportEmail);
        }
      })
      .catch(() => toast.error("تعذر تحميل بيانات المطور"))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    if (!displayName.trim()) {
      toast.error("اسم المطور مطلوب");
      return;
    }
    setBusy(true);
    try {
      const saved = await themeMarketplaceService.saveDeveloperProfile({
        displayName,
        slug,
        bio,
        website,
        supportEmail,
      });
      setProfile(saved);
      toast.success("تم حفظ بيانات المطور");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر حفظ البيانات");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DeveloperPortalLayout profile={loading ? undefined : profile} hideStatusBanner={!loading && profile === null}>
      <div className="mx-auto max-w-2xl">
        <div className="mb-4">
          <h1 className="text-2xl font-semibold">إعدادات المطور</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            بياناتك تظهر في صفحة القالب بجانب اسم المطور.
          </p>
        </div>

        <div className="space-y-4 rounded-xl border border-border/70 bg-card p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">اسم العرض / الاستوديو</label>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="MaxP Studio"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">المعرّف (Slug)</label>
              <input
                dir="ltr"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                placeholder="maxp-studio"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">بريد الدعم الفني</label>
              <input
                dir="ltr"
                value={supportEmail}
                onChange={(event) => setSupportEmail(event.target.value)}
                placeholder="support@example.com"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">الموقع الإلكتروني</label>
              <input
                dir="ltr"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">نبذة عن الاستوديو</label>
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder="نبذة عن استوديو التصميم وأعمالك."
              className="min-h-[110px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97] disabled:opacity-60"
              disabled={busy || loading}
              onClick={save}
            >
              {busy ? "…" : "حفظ التغييرات"}
            </button>
            <button
              type="button"
              className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
              onClick={() => navigate("/developer/themes")}
            >
              رجوع
            </button>
          </div>
        </div>
      </div>
    </DeveloperPortalLayout>
  );
}
