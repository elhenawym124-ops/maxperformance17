import {
  ANY_ACCOUNT,
  buildChannelRows,
  rowsAreDirty,
  rowsSignature,
  toBindingPayload,
  type ChannelAccount,
  type ChannelBinding,
  type ChannelMeta,
} from "../channelsModel";

const t = (key: string, fallback: string, options?: Record<string, unknown>) =>
  String(fallback).replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options?.[name] ?? ""));

const channels: ChannelMeta[] = [
  { key: "whatsapp", label: "واتساب" },
  { key: "telegram", label: "تيليجرام" },
];

const accounts: ChannelAccount[] = [
  { channel: "whatsapp", accountId: "session-1", label: "الرقم الأساسي", status: "CONNECTED" },
  { channel: "whatsapp", accountId: "session-2", label: "رقم المبيعات", status: "DISCONNECTED" },
  { channel: "telegram", accountId: "bot-1", label: "بوت الدعم", status: "CONNECTED" },
];

const bindings: ChannelBinding[] = [
  { channel: "whatsapp", account_id: ANY_ACCOUNT, agent_id: "agent-1", is_active: true },
  { channel: "whatsapp", account_id: "session-2", agent_id: "agent-2", is_active: false },
  { channel: "telegram", account_id: "bot-1", agent_id: "agent-1", is_active: true },
];

describe("buildChannelRows", () => {
  it("creates one company-default row per channel plus one row per account", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t);

    expect(rows.map((row) => row.key)).toEqual([
      "whatsapp:*",
      "whatsapp:session-1",
      "whatsapp:session-2",
      "telegram:*",
      "telegram:bot-1",
    ]);
    expect(rows.filter((row) => row.isDefaultAccount)).toHaveLength(2);
    expect(rows[0].label).toBe("كل حسابات واتساب");
  });

  it("maps bindings onto their exact account and keeps inactive state", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t);
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

    expect(byKey["whatsapp:*"].agentId).toBe("agent-1");
    expect(byKey["whatsapp:session-1"].agentId).toBeNull();
    expect(byKey["whatsapp:session-2"].agentId).toBe("agent-2");
    expect(byKey["whatsapp:session-2"].isActive).toBe(false);
    expect(byKey["telegram:bot-1"].agentId).toBe("agent-1");
  });

  it("ignores bindings for channels that are not listed", () => {
    const rows = buildChannelRows(
      channels,
      accounts,
      [{ channel: "tiktok", account_id: ANY_ACCOUNT, agent_id: "agent-9", is_active: true }],
      t,
    );

    expect(rows.every((row) => row.agentId === null)).toBe(true);
    expect(rows).toHaveLength(5);
  });

  it("keeps account status so the row can show the connection dot", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t);

    expect(rows.find((row) => row.key === "whatsapp:session-1")?.status).toBe("CONNECTED");
    expect(rows.find((row) => row.key === "whatsapp:session-2")?.status).toBe("DISCONNECTED");
  });
});

describe("toBindingPayload", () => {
  it("sends only rows that have an agent", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t);
    const payload = toBindingPayload(rows);

    expect(payload).toEqual([
      { channel: "whatsapp", account_id: ANY_ACCOUNT, agent_id: "agent-1", is_active: true },
      { channel: "whatsapp", account_id: "session-2", agent_id: "agent-2", is_active: false },
      { channel: "telegram", account_id: "bot-1", agent_id: "agent-1", is_active: true },
    ]);
  });

  it("drops a row when the merchant clears its agent", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t).map((row) =>
      row.key === "telegram:bot-1" ? { ...row, agentId: null } : row,
    );

    expect(toBindingPayload(rows).some((row) => row.channel === "telegram")).toBe(false);
  });
});

describe("rowsAreDirty", () => {
  it("is false for the untouched baseline", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t);

    expect(rowsAreDirty(rows, rowsSignature(rows))).toBe(false);
  });

  it("is true after an assignment change", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t);
    const baseline = rowsSignature(rows);
    const edited = rows.map((row) =>
      row.key === "whatsapp:session-1" ? { ...row, agentId: "agent-3" } : row,
    );

    expect(rowsAreDirty(edited, baseline)).toBe(true);
  });

  it("is true when only the on/off switch changes", () => {
    const rows = buildChannelRows(channels, accounts, bindings, t);
    const baseline = rowsSignature(rows);
    const edited = rows.map((row) =>
      row.key === "telegram:bot-1" ? { ...row, isActive: false } : row,
    );

    expect(rowsAreDirty(edited, baseline)).toBe(true);
  });

  it("is false for an empty table", () => {
    expect(rowsAreDirty([], "anything")).toBe(false);
  });
});
