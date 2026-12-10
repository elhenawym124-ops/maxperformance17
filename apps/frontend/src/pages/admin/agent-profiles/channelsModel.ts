/**
 * Model for the per-agent channel settings tab.
 *
 * The question this model answers is agent-scoped: "which channels can reach
 * THIS agent right now, which ones are still free, and which ones belong to a
 * different agent?" — not the company-wide channel→agent grid.
 */

export interface ChannelMeta {
  key: string;
  label: string;
}

export interface ChannelAccount {
  channel: string;
  accountId: string;
  label: string;
  status?: string | null;
}

export interface ChannelBinding {
  channel: string;
  account_id: string;
  agent_id: string;
  is_active: boolean;
}

export interface AgentOption {
  id: string;
  name: string;
  role?: string;
  status?: string;
}

export interface BindingPayload {
  channel: string;
  account_id: string;
  agent_id: string;
  is_active: boolean;
}

/** A channel endpoint: one connected account, or the channel itself. */
export interface ChannelSlot {
  key: string;
  channel: string;
  channelLabel: string;
  accountId: string;
  label: string;
  status?: string | null;
  isActive: boolean;
  ownerAgentId: string | null;
  ownerAgentName: string | null;
}

/** Channels that are reached through a concrete account (number / bot / page). */
export const ACCOUNT_BASED_CHANNELS = new Set([
  "whatsapp",
  "telegram",
  "messenger",
  "instagram",
  "tiktok",
]);

/** Account id used for channels that have no per-account endpoints. */
export const DIRECT_CHANNEL_ACCOUNT = "*";

export function bindingKey(channel: string, accountId: string): string {
  return `${channel}:${accountId}`;
}

export function isAccountBasedChannel(channel: string): boolean {
  return ACCOUNT_BASED_CHANNELS.has(String(channel || "").toLowerCase());
}

/**
 * Builds every endpoint the company can route, with its current owner.
 * Endpoints without a binding have `ownerAgentId = null` and are free to bind.
 */
export function buildChannelSlots(params: {
  channels: ChannelMeta[];
  accounts: ChannelAccount[];
  bindings: ChannelBinding[];
  agentNames?: Record<string, string>;
}): ChannelSlot[] {
  const { channels, accounts, bindings, agentNames = {} } = params;
  const channelLabels = new Map(channels.map((channel) => [channel.key, channel.label]));
  const accountsByKey = new Map(
    accounts.map((account) => [bindingKey(account.channel, account.accountId), account]),
  );
  const bindingByKey = new Map(
    bindings.map((binding) => [bindingKey(binding.channel, binding.account_id), binding]),
  );

  const slots: ChannelSlot[] = [];

  const pushSlot = (
    channel: string,
    accountId: string,
    accountLabel: string | null,
    status: string | null | undefined,
  ) => {
    const key = bindingKey(channel, accountId);
    const binding = bindingByKey.get(key);
    slots.push({
      key,
      channel,
      channelLabel: channelLabels.get(channel) || channel,
      accountId,
      label: accountLabel || channelLabels.get(channel) || channel,
      status: status ?? null,
      isActive: binding ? binding.is_active !== false : true,
      ownerAgentId: binding ? binding.agent_id : null,
      ownerAgentName: binding ? agentNames[binding.agent_id] || null : null,
    });
  };

  // 1) Connected accounts, bound or not.
  for (const account of accounts) {
    pushSlot(account.channel, account.accountId, account.label, account.status);
  }

  // 2) Channels without accounts (dashboard, web chat, …) that are routed
  //    directly, plus a stray binding for an account we no longer list.
  const seen = new Set(slots.map((slot) => slot.key));
  for (const channel of channels) {
    if (isAccountBasedChannel(channel.key)) continue;
    const key = bindingKey(channel.key, DIRECT_CHANNEL_ACCOUNT);
    if (seen.has(key)) continue;
    seen.add(key);
    pushSlot(channel.key, DIRECT_CHANNEL_ACCOUNT, null, null);
  }
  for (const binding of bindings) {
    const key = bindingKey(binding.channel, binding.account_id);
    if (seen.has(key)) continue;
    seen.add(key);
    const account = accountsByKey.get(key);
    pushSlot(binding.channel, binding.account_id, account?.label || null, account?.status ?? null);
  }

  return slots;
}

export function splitSlotsForAgent(
  slots: ChannelSlot[],
  agentId: string,
): { bound: ChannelSlot[]; available: ChannelSlot[]; taken: ChannelSlot[] } {
  const bound: ChannelSlot[] = [];
  const available: ChannelSlot[] = [];
  const taken: ChannelSlot[] = [];

  for (const slot of slots) {
    if (!slot.ownerAgentId) available.push(slot);
    else if (slot.ownerAgentId === agentId) bound.push(slot);
    else taken.push(slot);
  }
  return { bound, available, taken };
}

/**
 * The API replaces the whole company set, so a per-agent screen must resend
 * every other agent's binding untouched — otherwise saving one agent silently
 * detaches all the others.
 */
export function mergeAgentBindings(
  existing: ChannelBinding[],
  agentId: string,
  desiredForAgent: { channel: string; accountId: string; isActive: boolean }[],
): BindingPayload[] {
  const merged = new Map<string, BindingPayload>();

  for (const binding of existing) {
    if (binding.agent_id === agentId) continue;
    merged.set(bindingKey(binding.channel, binding.account_id), {
      channel: binding.channel,
      account_id: binding.account_id,
      agent_id: binding.agent_id,
      is_active: binding.is_active !== false,
    });
  }

  for (const binding of desiredForAgent) {
    merged.set(bindingKey(binding.channel, binding.accountId), {
      channel: binding.channel,
      account_id: binding.accountId,
      agent_id: agentId,
      is_active: binding.isActive,
    });
  }

  return [...merged.values()];
}

export function slotsForAgent(slots: ChannelSlot[], agentId: string) {
  return slots
    .filter((slot) => slot.ownerAgentId === agentId)
    .map((slot) => ({
      channel: slot.channel,
      accountId: slot.accountId,
      isActive: slot.isActive,
    }));
}
