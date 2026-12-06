import DeveloperPortalLayout from "./DeveloperPortalLayout";

export default function ThemeDeveloperPayouts() {
  return (
    <DeveloperPortalLayout>
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            ["الرصيد المتاح للسحب", "0 EGP"],
            ["أرباح معلقة (فترة الضمان)", "0 EGP"],
            ["إجمالي المدفوعات المصروفة", "0 EGP"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border/70 bg-card p-4">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
            </div>
          ))}
        </div>

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
            <h2 className="text-sm font-semibold">سجل التسويات والأرباح</h2>
            <span className="text-xs text-muted-foreground">عمولة المنصة 15%</span>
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
    </DeveloperPortalLayout>
  );
}
