/**
 * Shared role label helper.
 *
 * This used to live under `pages/super-admin/company-details/helpers.ts`.
 * Because Vite groups every file under `pages/super-admin/**` into the
 * `route-super-admin` chunk, importing this one tiny helper from the layout
 * pulled the whole super-admin chunk (and its dependencies) into every page.
 * Keeping it in `src/utils` keeps the shell's static graph free of route code.
 */
export function getRoleLabel(role: string): string {
  switch (String(role || "").trim().toUpperCase().replace(/[\s-]+/g, "_")) {
    case "OWNER": return "مالك الشركة";
    case "SUPER_ADMIN": return "مسؤول عام";
    case "SYSTEM": return "حساب نظام";
    case "BOT": return "حساب آلي";
    case "API": return "حساب ربط برمجي";
    case "SERVICE": return "حساب خدمة";
    case "PROJECT_MANAGER": return "مدير مشروع";
    case "TEAM_LEAD": return "قائد فريق";
    case "DEVELOPER": return "مطوّر";
    case "TESTER": return "مختبر جودة";
    case "COMPANY_ADMIN": return "مدير شركة";
    case "MANAGER": return "مدير";
    case "AGENT": return "موظف";
    case "AFFILIATE": return "مسوّق بالعمولة";
    default: return "عضو";
  }
}

export default getRoleLabel;
