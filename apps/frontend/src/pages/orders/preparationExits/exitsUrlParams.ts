import {
  isFlagKey,
  isGroupParam,
  isLocalDateString,
  type FlagKey,
  type GroupParam,
} from "./preparationExitsApi";

export interface ExitsUrlState {
  q: string;
  from: string;
  to: string;
  group: GroupParam;
  flag: FlagKey | "";
  early: boolean;
  stage: string;
  actor: string;
  page: number;
}

const parsePage = (raw: string | null): number => {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
};

export function readExitsUrlState(
  params: URLSearchParams,
  defaultRange: { from: string; to: string },
): ExitsUrlState {
  const rawFrom = params.get("from");
  const rawTo = params.get("to");
  const rawFlag = params.get("flag");
  const rawGroup = params.get("group");

  const flag: FlagKey | "" = isFlagKey(rawFlag) ? rawFlag : "";
  const group: GroupParam =
    flag === "" && isGroupParam(rawGroup) ? rawGroup : "not_shipped";
  const early = flag === "" && group === "shipped" && params.get("early") === "1";

  return {
    q: params.get("q") ?? "",
    from: isLocalDateString(rawFrom) ? rawFrom : defaultRange.from,
    to: isLocalDateString(rawTo) ? rawTo : defaultRange.to,
    group,
    flag,
    early,
    stage: params.get("stage") ?? "",
    actor: params.get("actor") ?? "",
    page: parsePage(params.get("page")),
  };
}

export function buildExitsUrlParams(
  current: URLSearchParams,
  state: ExitsUrlState,
  defaultRange: { from: string; to: string },
): URLSearchParams {
  const next = new URLSearchParams(current);

  const setOrDelete = (key: string, value: string | null) => {
    if (value) next.set(key, value);
    else next.delete(key);
  };

  setOrDelete("q", state.q);

  const isDefaultRange =
    state.from === defaultRange.from && state.to === defaultRange.to;
  setOrDelete("from", isDefaultRange ? null : state.from);
  setOrDelete("to", isDefaultRange ? null : state.to);

  setOrDelete("flag", state.flag || null);
  setOrDelete(
    "group",
    state.flag === "" && state.group !== "not_shipped" ? state.group : null,
  );
  setOrDelete(
    "early",
    state.flag === "" && state.group === "shipped" && state.early ? "1" : null,
  );
  setOrDelete("stage", state.stage || null);
  setOrDelete("actor", state.actor || null);
  setOrDelete("page", state.page > 1 ? String(state.page) : null);

  return next;
}
