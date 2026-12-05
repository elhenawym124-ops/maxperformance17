import { useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuthSimple";

export default function ThemeDeveloperPayouts() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const developerName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    user?.company?.name ||
    "Developer";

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
              <button onClick={() => navigate("/theme-developer/payouts")} className="text-white">Payouts</button>
              <button onClick={() => navigate("/theme-developer/settings")} className="text-white/70 hover:text-white">Settings</button>
            </nav>
          </div>
          <span className="text-xs text-white/80">{developerName}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ["Available balance", "0 EGP"],
          ["Pending earnings", "0 EGP"],
          ["Paid out", "0 EGP"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border/70 bg-card p-4">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
          <h2 className="text-sm font-semibold">Payout history</h2>
          <span className="text-xs text-muted-foreground">15% platform fee</span>
        </div>
        <div className="p-8 text-center text-sm text-muted-foreground">
          لا توجد أرباح بعد. تظهر هنا بعد بيع أول قالب مدفوع واعتماد التسوية.
        </div>
      </div>

      <div className="rounded-xl border border-border/70 bg-card p-5 text-sm leading-6 text-muted-foreground">
        أرباح القوالب المدفوعة تُحسب بعد خصم عمولة المنصة 15%، وتُصرف بعد انتهاء فترة الاسترداد
        واكتمال بيانات الحساب البنكي والفوترة.
      </div>
    </div>
  );
}
