import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperProfile,
} from "../../services/themeMarketplaceService";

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
    <div dir="rtl" className="space-y-5">
      <div className="rounded-xl bg-petrol px-6 py-5 text-white">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-8">
            <div className="text-sm font-semibold tracking-tight">
              MaxP <span className="font-normal text-white/60">partners</span>
            </div>
            <nav className="flex items-center gap-4 text-xs">
              <button onClick={() => navigate("/theme-developer")} className="text-white/70 hover:text-white">Home</button>
              <button onClick={() => navigate("/theme-developer")} className="text-white/70 hover:text-white">Themes</button>
              <button onClick={() => navigate("/theme-developer/payouts")} className="text-white/70 hover:text-white">Payouts</button>
              <button onClick={() => navigate("/theme-developer/settings")} className="text-white">Settings</button>
            </nav>
          </div>
          <span className="text-xs text-white/80">{profile?.status === "ACTIVE" ? "Active" : "Pending review"}</span>
        </div>
      </div>

      <div className="mx-auto max-w-2xl">
        <div className="mb-4">
          <h1 className="text-2xl font-semibold">Developer settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">بياناتك تظهر في صفحة القالب بجانب اسم المطور.</p>
        </div>

        <div className="space-y-4 rounded-xl border border-border/70 bg-card p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">Display name</label>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="MaxP Studio"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">Developer slug</label>
              <input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                placeholder="maxp-studio"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">Support email</label>
              <input
                value={supportEmail}
                onChange={(event) => setSupportEmail(event.target.value)}
                placeholder="support@example.com"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">Website</label>
              <input
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">Bio</label>
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder="نبذة عن استوديو التصميم وأعمالك."
              className="min-h-[110px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97] disabled:opacity-60"
              disabled={busy || loading}
              onClick={save}
            >
              {busy ? "…" : "Save"}
            </button>
            <button
              className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
              onClick={() => navigate("/theme-developer")}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
