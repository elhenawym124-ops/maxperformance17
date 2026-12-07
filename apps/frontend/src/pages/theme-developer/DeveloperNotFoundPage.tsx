import { Link } from "react-router-dom";
import { Compass, LayoutDashboard, Palette } from "lucide-react";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

export default function DeveloperNotFoundPage() {
  return (
    <DeveloperPortalLayout>
      <div className="mx-auto max-w-lg rounded-2xl border border-border/70 bg-card p-8 text-center shadow-sm">
        <div className="mx-auto grid size-12 place-items-center rounded-xl bg-petrol/10 text-petrol">
          <Compass className="size-6" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-foreground">
          الصفحة المطلوبة غير موجودة في بوابة المطورين
        </h1>
        <p className="mt-2 text-xs leading-6 text-muted-foreground">
          تحقق من صحة الرابط أو ارجع إلى لوحة بوابة المطورين لمتابعة إدارة القوالب والتوثيق والأرباح.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link
            to="/developer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <LayoutDashboard className="size-3.5" />
            <span>الرئيسية للمطورين</span>
          </Link>
          <Link
            to="/developer/themes"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-4 py-2 text-xs font-medium hover:bg-muted/40"
          >
            <Palette className="size-3.5" />
            <span>قوالبي</span>
          </Link>
        </div>
      </div>
    </DeveloperPortalLayout>
  );
}
