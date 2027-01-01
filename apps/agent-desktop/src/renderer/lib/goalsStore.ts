export type PersistentGoalStatus = 'active' | 'achieved' | 'paused' | 'capped';
export type PersistentGoalCadence = 'daily' | '6h' | 'weekly';

export interface PersistentGoal {
  id: string;
  title: string;
  targetCondition: string;
  agentId: string;
  cadence: PersistentGoalCadence;
  maxAttempts: number;
  attemptsDone: number;
  status: PersistentGoalStatus;
  lastRunAt: string | null;
  createdAt: string;
}

export interface GoalBlueprint {
  id: string;
  title: string;
  targetCondition: string;
  cadence: PersistentGoalCadence;
  maxAttempts: number;
  preferredRoles: string[];
}

export const GOAL_BLUEPRINTS: GoalBlueprint[] = [
  {
    id: 'late-shipments',
    title: 'خفض الشحنات المتأخرة مع بوسطة وأرامكس',
    targetCondition: 'نزول نسبة الشحنات المتأخرة لأقل من 3% من إجمالي الشحنات المفتوحة',
    cadence: 'daily',
    maxAttempts: 10,
    preferredRoles: ['SHIPPING', 'SUPER_ORCHESTRATOR'],
  },
  {
    id: 'eid-stock-guard',
    title: 'مراقبة نفاذ مقاسات الكولكشن الأكثر مبيعًا',
    targetCondition: 'تغطية كل المقاسات الأساسية بمخزون يكفي 14 يومًا على الأقل',
    cadence: 'daily',
    maxAttempts: 14,
    preferredRoles: ['INVENTORY', 'STOCK_MONITOR', 'SUPER_ORCHESTRATOR'],
  },
  {
    id: 'cpa-optimization',
    title: 'تحسين تكلفة الرسالة (CPA) على حملات ميتا',
    targetCondition: 'استقرار متوسط ROAS أعلى من 3.5x لمدة 3 أيام متتالية',
    cadence: 'daily',
    maxAttempts: 7,
    preferredRoles: ['MEDIA_BUYER', 'SUPER_ORCHESTRATOR'],
  },
];

const goalsKey = (scope: string) => `agent-studio:persistent-goals:v1:${scope}`;

export function loadPersistentGoals(scope: string): PersistentGoal[] {
  try {
    const raw = localStorage.getItem(goalsKey(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PersistentGoal[]) : [];
  } catch {
    return [];
  }
}

export function savePersistentGoals(scope: string, goals: PersistentGoal[]): void {
  try {
    localStorage.setItem(goalsKey(scope), JSON.stringify(goals.slice(0, 30)));
  } catch {
    // ignore quota errors
  }
}

export function createPersistentGoal(
  scope: string,
  input: {
    title: string;
    targetCondition: string;
    agentId: string;
    cadence?: PersistentGoalCadence;
    maxAttempts?: number;
  },
): PersistentGoal[] {
  const next: PersistentGoal = {
    id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim().slice(0, 140),
    targetCondition: input.targetCondition.trim().slice(0, 260),
    agentId: input.agentId,
    cadence: input.cadence ?? 'daily',
    maxAttempts: Math.max(1, Math.min(60, Math.round(input.maxAttempts ?? 10))),
    attemptsDone: 0,
    status: 'active',
    lastRunAt: null,
    createdAt: new Date().toISOString(),
  };
  const updated = [next, ...loadPersistentGoals(scope)];
  savePersistentGoals(scope, updated);
  return updated;
}

export function recordGoalAttempt(scope: string, goalId: string): { goals: PersistentGoal[]; goal: PersistentGoal | null } {
  const list = loadPersistentGoals(scope);
  let target: PersistentGoal | null = null;
  const updated = list.map((g) => {
    if (g.id !== goalId) return g;
    const attemptsDone = g.attemptsDone + 1;
    const status: PersistentGoalStatus = attemptsDone >= g.maxAttempts ? 'capped' : 'active';
    target = { ...g, attemptsDone, status, lastRunAt: new Date().toISOString() };
    return target;
  });
  savePersistentGoals(scope, updated);
  return { goals: updated, goal: target };
}

export function updateGoalStatus(scope: string, goalId: string, status: PersistentGoalStatus): PersistentGoal[] {
  const updated = loadPersistentGoals(scope).map((g) => (g.id === goalId ? { ...g, status } : g));
  savePersistentGoals(scope, updated);
  return updated;
}

export function deletePersistentGoal(scope: string, goalId: string): PersistentGoal[] {
  const updated = loadPersistentGoals(scope).filter((g) => g.id !== goalId);
  savePersistentGoals(scope, updated);
  return updated;
}

export function buildGoalTurnPrompt(goal: PersistentGoal): string {
  return [
    `[متابعة هدف مستمر — جولة ${goal.attemptsDone}/${goal.maxAttempts}]`,
    `الهدف: ${goal.title}`,
    `شرط التحقق والتوقف: ${goal.targetCondition}`,
    'المطلوب الآن: افحص الأرقام الفعلية الحالية، حدّد هل تحقق الشرط أم لا، واذكر الإجراء العملي التالي مع تحديث قائمة المهام عبر manage_todo إن لزم الأمر.',
  ].join('\n');
}
