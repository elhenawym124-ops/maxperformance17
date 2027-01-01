import labels from "./agentToolLabels.json";

/** Names that are no tool in apps/ai-service/src/tools: old ones still found in saved chats, and tools of the database catalog. */
const OTHER_NAMES: Record<string, string> = {
  agency_clients: "قائمة عملاء الوكالة",
  agency_invoices: "فواتير الوكالة",
  agency_margins: "هوامش الربح",
  agent_assign_task: "تكليف وكيل بمهمة",
  agent_handoff: "تحويل لوكيل آخر",
  agent_list_agents: "قائمة الوكلاء",
  agent_read_state: "حالة الوكلاء",
  agent_run_task: "سؤال وكيل آخر",
  agent_search_agents: "البحث عن وكيل",
  agent_update_profile: "تعديل ملف وكيل",
  bridge_get_treasury_categories: "بنود الخزينة",
  bridge_get_treasury_expenses: "مصروفات الخزينة",
  bridge_get_treasury_expenses_stats: "إحصائيات المصروفات",
  employee_monitor_summary: "ملخص متابعة موظف",
  hr_attendance_list: "سجل الحضور",
  hr_departments_list: "الأقسام",
  hr_departments_stats: "إحصائيات الأقسام",
  hr_employee_get: "بيانات موظف",
  hr_employees_list: "الموظفون",
  hr_employees_stats: "إحصائيات الموظفين",
  hr_leaves_list: "الإجازات",
  hr_online_team: "المتصلون الآن",
  hr_shifts_list: "الورديات",
  returns_request_get: "تفاصيل طلب مرتجع",
  returns_request_review: "مراجعة طلب مرتجع",
  returns_requests_list: "طلبات المرتجعات",
  skill_manage: "إدارة مهارة",
  team_monitor_overview: "متابعة الفريق",
  team_user_get: "بيانات مستخدم",
  team_users_list: "مستخدمو الفريق",
  team_users_statistics: "إحصائيات المستخدمين",
};

/**
 * Arabic tool names. agentToolLabels.json is generated from the tool definitions: change a name there
 * (apps/ai-service, python -m scripts.build_tool_labels), never here.
 */
export const AGENT_TOOL_LABELS: Record<string, string> = { ...labels, ...OTHER_NAMES };
