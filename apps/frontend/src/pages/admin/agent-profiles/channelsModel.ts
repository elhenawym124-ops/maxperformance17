/**
 * Pure model for the per-agent channels tab.
 *
 * Kept separate from the component so the routing rules (which row wins, what
 * gets saved, when the form is dirty) are testable without Radix or a DOM.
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

export interface BindingRow {
  key: string;
  channel: string;
  accountId: string;
  label: string;
  status?: string | null;
  isDefaultAccount: boolean;
  agentId: string | null;
  isActive: boolean;
}

export interface BindingPayload {
  channel: string;
  account_id: string;
  agent_id: string;
  is_active: boolean;
}

export const ANY_ACCOUNT = "*";

type Translate = (key: string, fallback: string, options?: Record<string, unknown>) => string;

export function rowSignature(row: BindingRow): string {
  return `${row.channel}:${row.accountId}:${row.agentId || ""}:${row.isActive ? 1 : 0}`;
}

export function rowsSignature(rows: BindingRow[]): string {
  return rows.map(rowSignature).join("|");
}

/**
 * One row for the channel default (`*`) plus one per connected account.
 * A row with `agentId === null` means "nobody answers here" and is simply not
 * sent on save (the ai-service replaces the whole set).
 */
export function buildChannelRows(
  channelList: ChannelMeta[],
  accountList: ChannelAccount[],
  bindingList: ChannelBinding[],
  t: Translate,
): BindingRow[] {
  const byKey = new Map<string, ChannelBinding>();
  for (const binding of bindingList) {
    byKey.set(`${binding.channel}:${binding.account_id}`, binding);
  }

  const rows: BindingRow[] = [];
  for (const channel of channelList) {
    const companyDefault = byKey.get(`${channel.key}:${ANY_ACCOUNT}`);
    rows.push({
      key: `${channel.key}:${ANY_ACCOUNT}`,
      channel: channel.key,
      accountId: ANY_ACCOUNT,
      label: t("agentProfiles.channels.allAccounts", "كل حسابات {{channel}}", {
        channel: channel.label,
      }),
      isDefaultAccount: true,
      agentId: companyDefault?.agent_id || null,
      isActive: companyDefault ? companyDefault.is_active !== false : true,
    });

    for (const account of accountList.filter((item) => item.channel === channel.key)) {
      const binding = byKey.get(`${channel.key}:${account.accountId}`);
      rows.push({
        key: `${channel.key}:${account.accountId}`,
        channel: channel.key,
        accountId: account.accountId,
        label: account.label,
        status: account.status,
        isDefaultAccount: false,
        agentId: binding?.agent_id || null,
        isActive: binding ? binding.is_active !== false : true,
      });
    }
  }
  return rows;
}

export function toBindingPayload(rows: BindingRow[]): BindingPayload[] {
  return rows
    .filter((row) => Boolean(row.agentId))
    .map((row) => ({
      channel: row.channel,
      account_id: row.accountId,
      agent_id: row.agentId as string,
      is_active: row.isActive,
    }));
}

export function rowsAreDirty(rows: BindingRow[], baseline: string): boolean {
  if (rows.length === 0) return false;
  return rowsSignature(rows) !== baseline;
}
