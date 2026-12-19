export interface CarrierOption {
  id: string;
  name: string;
  providerKey?: string | null;
  integrationMode?: string | null;
  isActive?: boolean;
}

export interface GroupMember {
  id?: string;
  shippingCompanyId: string;
  carrierName?: string | null;
  carrierActive?: boolean;
  isActive: boolean;
  priority: number;
  weight: number;
  quota: number | null;
  cost?: number | null;
  etaDays?: number | null;
  batchOrder: number;
  usedCount?: number;
}

export interface DistributionGroup {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  priority: number;
  strategy: string;
  resetPeriod: string;
  onExhausted: string;
  allowCarrierFallback?: boolean;
  scope?: any;
  fallbackCarrierIds: string[];
  periodKey?: string;
  cursor?: number;
  decisionSeq?: number;
  members: GroupMember[];
}

export interface MemberEditor {
  shippingCompanyId: string;
  isActive: boolean;
  priority: string;
  weight: string;
  quota: string;
  cost: string;
  etaDays: string;
  batchOrder: string;
}

export interface GroupEditorState {
  id?: string;
  name: string;
  isActive: boolean;
  priority: string;
  strategy: string;
  resetPeriod: string;
  onExhausted: string;
  allowCarrierFallback: boolean;
  scopeGovs: string;
  scopeExcluded: string;
  scopeCities: string;
  scopeStoreIds: string;
  minCod: string;
  maxCod: string;
  minWeight: string;
  maxWeight: string;
  weekdays: number[];
  hourStart: string;
  hourEnd: string;
  productIds: string;
  excludeProductIds: string;
  fallbackCarrierIds: string[];
  members: MemberEditor[];
}

export const STRATEGY_LABELS: Record<string, string> = {
  PRIORITY: "أولوية ثابتة",
  ROUND_ROBIN: "توزيع بالتساوي",
  WEIGHTED: "توزيع بأوزان",
  QUOTA_BATCH: "دفعات بحصص",
  LEAST_USED: "الأقل استخداماً",
  CHEAPEST: "الأقل تكلفة",
  FASTEST: "الأسرع توصيلاً",
};

export const WEEKDAY_LABELS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const RESET_LABELS: Record<string, string> = {
  NONE: "بدون تصفير",
  DAILY: "تصفير يومي",
  WEEKLY: "تصفير أسبوعي",
  MONTHLY: "تصفير شهري",
};

export const EXHAUSTED_LABELS: Record<string, string> = {
  NEXT_MEMBER: "العضو التالي",
  FALLBACK_CARRIER: "شركة بديلة",
  STOP_AND_ALERT: "إيقاف وتنبيه",
};

export const listToText = (value: unknown): string => {
  if (Array.isArray(value)) return value.map((entry) => String(entry)).join("، ");
  return String(value || "");
};

export const textToList = (value: string): string[] =>
  String(value || "")
    .split(/[,،\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

export const blankMember = (carrierId: string, index: number): MemberEditor => ({
  shippingCompanyId: carrierId,
  isActive: true,
  priority: "100",
  weight: "1",
  quota: "",
  cost: "",
  etaDays: "",
  batchOrder: String(index),
});

export const blankEditor = (carriers: CarrierOption[]): GroupEditorState => {
  const firstCarrier = carriers[0];
  return {
    name: "",
    isActive: true,
    priority: "100",
    strategy: "ROUND_ROBIN",
    resetPeriod: "NONE",
    onExhausted: "NEXT_MEMBER",
    allowCarrierFallback: false,
    scopeGovs: "",
    scopeExcluded: "",
    scopeCities: "",
    scopeStoreIds: "",
    minCod: "",
    maxCod: "",
    minWeight: "",
    maxWeight: "",
    weekdays: [],
    hourStart: "",
    hourEnd: "",
    productIds: "",
    excludeProductIds: "",
    fallbackCarrierIds: [],
    members: firstCarrier ? [blankMember(firstCarrier.id, 0)] : [],
  };
};

export const editorFromGroup = (group: DistributionGroup): GroupEditorState => {
  const scope = group.scope && typeof group.scope === "object" ? group.scope : {};
  return {
    id: group.id,
    name: group.name || "",
    isActive: group.isActive !== false,
    priority: String(group.priority ?? 100),
    strategy: group.strategy || "PRIORITY",
    resetPeriod: group.resetPeriod || "NONE",
    onExhausted: group.allowCarrierFallback === true ? (group.onExhausted || "NEXT_MEMBER") : (group.onExhausted === "FALLBACK_CARRIER" ? "STOP_AND_ALERT" : (group.onExhausted || "NEXT_MEMBER")),
    allowCarrierFallback: group.allowCarrierFallback === true,
    scopeGovs: listToText(scope.governorates),
    scopeExcluded: listToText(scope.excludedGovernorates),
    scopeCities: listToText(scope.cities),
    scopeStoreIds: listToText(scope.storeIds),
    minCod: scope.minCod ? String(scope.minCod) : "",
    maxCod: scope.maxCod ? String(scope.maxCod) : "",
    minWeight: scope.minWeightKg ? String(scope.minWeightKg) : "",
    maxWeight: scope.maxWeightKg ? String(scope.maxWeightKg) : "",
    weekdays: Array.isArray(scope.weekdays)
      ? scope.weekdays.map(Number).filter((day: number) => Number.isInteger(day) && day >= 0 && day <= 6)
      : [],
    hourStart:
      scope.hourStart === undefined || scope.hourStart === null ? "" : String(scope.hourStart),
    hourEnd: scope.hourEnd === undefined || scope.hourEnd === null ? "" : String(scope.hourEnd),
    productIds: listToText(scope.productIds ?? scope.includeProductIds),
    excludeProductIds: listToText(scope.excludeProductIds),
    fallbackCarrierIds: Array.isArray(group.fallbackCarrierIds) ? group.fallbackCarrierIds : [],
    members: (group.members || []).map((member, index) => ({
      shippingCompanyId: member.shippingCompanyId,
      isActive: member.isActive !== false,
      priority: String(member.priority ?? 100),
      weight: String(member.weight ?? 1),
      quota: member.quota === null || member.quota === undefined ? "" : String(member.quota),
      cost: member.cost === null || member.cost === undefined ? "" : String(member.cost),
      etaDays: member.etaDays === null || member.etaDays === undefined ? "" : String(member.etaDays),
      batchOrder: String(member.batchOrder ?? index),
    })),
  };
};

interface GroupScopePayload {
  governorates?: string[];
  excludedGovernorates?: string[];
  cities?: string[];
  storeIds?: string[];
  minCod?: number;
  maxCod?: number;
  minWeightKg?: number;
  maxWeightKg?: number;
  weekdays?: number[];
  hourStart?: number;
  hourEnd?: number;
  productIds?: string[];
  excludeProductIds?: string[];
}

export const buildGroupPayload = (editor: GroupEditorState) => {
  const scope: GroupScopePayload = {};
  const govs = textToList(editor.scopeGovs);
  const excluded = textToList(editor.scopeExcluded);
  const cities = textToList(editor.scopeCities);
  const storeIds = textToList(editor.scopeStoreIds);
  if (govs.length) scope.governorates = govs;
  if (excluded.length) scope.excludedGovernorates = excluded;
  if (cities.length) scope.cities = cities;
  if (storeIds.length) scope.storeIds = storeIds;
  if (Number(editor.minCod) > 0) scope.minCod = Number(editor.minCod);
  if (Number(editor.maxCod) > 0) scope.maxCod = Number(editor.maxCod);
  if (Number(editor.minWeight) > 0) scope.minWeightKg = Number(editor.minWeight);
  if (Number(editor.maxWeight) > 0) scope.maxWeightKg = Number(editor.maxWeight);
  if (editor.weekdays.length > 0) scope.weekdays = editor.weekdays;
  if (editor.hourStart !== "" && editor.hourEnd !== "") {
    scope.hourStart = Number(editor.hourStart);
    scope.hourEnd = Number(editor.hourEnd);
  }
  const productIds = textToList(editor.productIds);
  const excludeProductIds = textToList(editor.excludeProductIds);
  if (productIds.length) scope.productIds = productIds;
  if (excludeProductIds.length) scope.excludeProductIds = excludeProductIds;

  return {
    name: editor.name.trim(),
    isActive: editor.isActive,
    priority: editor.priority === "" ? 100 : Number(editor.priority),
    strategy: editor.strategy,
    resetPeriod: editor.resetPeriod,
    onExhausted: editor.allowCarrierFallback ? editor.onExhausted : (editor.onExhausted === "FALLBACK_CARRIER" ? "STOP_AND_ALERT" : editor.onExhausted),
    allowCarrierFallback: Boolean(editor.allowCarrierFallback),
    scope,
    fallbackCarrierIds: editor.allowCarrierFallback ? editor.fallbackCarrierIds : [],
    members: editor.members.map((member, index) => ({
      shippingCompanyId: member.shippingCompanyId,
      isActive: member.isActive,
      priority: member.priority === "" ? 100 : Number(member.priority),
      weight: member.weight === "" ? 1 : Number(member.weight),
      quota: member.quota.trim() === "" ? null : Number(member.quota),
      cost: member.cost.trim() === "" ? null : Number(member.cost),
      etaDays: member.etaDays.trim() === "" ? null : Number(member.etaDays),
      batchOrder: member.batchOrder === "" ? index : Number(member.batchOrder),
    })),
  };
};
