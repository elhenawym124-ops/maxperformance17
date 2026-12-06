import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Code2, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuthSimple";
import { themeMarketplaceService } from "../../services/themeMarketplaceService";
import { tokenManager } from "../../utils/tokenManager";

const toSlugPreview = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);

export default function DeveloperRegisterPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated, isLoading } = useAuth();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [slug, setSlug] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [bio, setBio] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate("/developer/themes", { replace: true });
    }
  }, [isAuthenticated, isLoading, navigate]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setError("الاسم الأول والأخير مطلوبان (حرفين على الأقل)");
      return;
    }
    if (!email.trim()) {
      setError("البريد الإلكتروني مطلوب");
      return;
    }
    if (password.length < 8) {
      setError("كلمة المرور يجب أن تكون 8 أحرف على الأقل");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await themeMarketplaceService.registerDeveloperAccount({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        password,
        displayName: displayName.trim() || `${firstName.trim()} ${lastName.trim()}`,
        slug: slug.trim() || undefined,
        supportEmail: supportEmail.trim() || email.trim(),
        website: website.trim() || undefined,
        bio: bio.trim() || undefined,
      });
      if (result.refreshToken) {
        tokenManager.setRefreshToken(result.refreshToken);
      }
      await login(result.user as unknown as Parameters<typeof login>[0], result.token);
      toast.success("تم إنشاء حساب المطور المستقل بنجاح");
      navigate("/developer/themes", { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "تعذر إنشاء حساب المطور",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div dir="rtl" className="flex min-h-screen flex-col bg-muted/25">
      <header className="border-b border-white/10 bg-petrol text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/developer" className="flex items-center gap-2 text-sm font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-white/10 text-emerald-300">
              <Code2 className="size-4" />
            </span>
            <span>
              MaxP <span className="font-normal text-white/70">partners</span>
            </span>
          </Link>
          <div className="flex items-center gap-3 text-xs">
            <Link to="/developer/docs" className="text-white/80 hover:text-white">
              التوثيق
            </Link>
            <Link
              to="/developer/login"
              className="rounded-lg border border-white/20 px-3 py-1.5 text-white hover:bg-white/10"
            >
              تسجيل الدخول
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center px-4 py-10">
        <div className="w-full rounded-2xl border border-border/70 bg-card p-6 shadow-sm md:p-8">
          <h1 className="text-xl font-bold text-foreground">إنشاء حساب مطور قوالب مستقل</h1>
          <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
            حساب مخصص لمطوري ومصممي القوالب بدون إنشاء متجر تجاري. بعد التسجيل تقدر تجهّز قوالبك ويتراجع تفعيل الحساب من الإدارة.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">الاسم الأول *</label>
                <input
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="أحمد"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">الاسم الأخير *</label>
                <input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="محمد"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">البريد الإلكتروني *</label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="studio@example.com"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium">كلمة المرور (8 أحرف+) *</label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-border bg-background py-2 pe-9 ps-3 text-sm outline-none focus:border-petrol"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-border/60 pt-4">
              <div className="mb-3 text-xs font-semibold text-foreground">
                بيانات ملف المطور (تظهر للتجار بجانب القالب)
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">اسم الاستوديو / المطور</label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="MaxP Studio"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">المعرّف (Slug اختياري)</label>
                  <input
                    dir="ltr"
                    value={slug}
                    onChange={(e) => setSlug(toSlugPreview(e.target.value))}
                    placeholder="maxp-studio"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">بريد الدعم الفني</label>
                  <input
                    type="email"
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    placeholder="support@studio.com"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">الموقع الإلكتروني</label>
                  <input
                    dir="ltr"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://studio.com"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                  />
                </div>
              </div>

              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium">نبذة مختصرة</label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="نبذة عن تخصصك في تصميم قوالب المتاجر."
                  className="min-h-[84px] w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-petrol"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {busy ? "جارٍ إنشاء الحساب…" : "إنشاء حساب مطور"}
            </button>
          </form>

          <div className="mt-5 border-t border-border/70 pt-4 text-center text-xs text-muted-foreground">
            عندك حساب بالفعل؟{" "}
            <Link to="/developer/login" className="font-medium text-emerald-700 hover:underline">
              سجّل الدخول من هنا
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
