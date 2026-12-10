import {
  DIRECT_CHANNEL_ACCOUNT,
  buildChannelSlots,
  mergeAgentBindings,
  slotsForAgent,
  splitSlotsForAgent,
  type ChannelAccount,
  type ChannelBinding,
  type ChannelMeta,
} from "../channelsModel";

const channels: ChannelMeta[] = [
  { key: "whatsapp", label: "واتساب" },
  { key: "telegram", label: "تيليجرام" },
  { key: "messenger", label: "ماسنجر" },
  { key: "dashboard", label: "المساعد التنفيذي" },
];

const accounts: ChannelAccount[] = [
  { channel: "whatsapp", accountId: "session-1", label: "0501234567", status: "CONNECTED" },
  { channel: "whatsapp", accountId: "session-2", label: "0559876543", status: "DISCONNECTED" },
  { channel: "telegram", accountId: "bot-1", label: "@support_bot", status: "CONNECTED" },
];

const bindings: ChannelBinding[] = [
  { channel: "whatsapp", account_id: "session-1", agent_id: "agent-1", is_active: true },
  { channel: "telegram", account_id: "bot-1", agent_id: "agent-1", is_active: false },
  { channel: "messenger", account_id: "page-1", agent_id: "agent-2", is_active: true },
];

const agentNames = { "agent-1": "ياسمين", "agent-2": "سارة" };

const slots = () => buildChannelSlots({ channels, accounts, bindings, agentNames });

describe("buildChannelSlots", () => {
  it("lists every connected account plus direct channels without accounts", () => {
    const keys = slots().map((slot) => slot.key);

    expect(keys).toEqual([
      "whatsapp:session-1",
      "whatsapp:session-2",
      "telegram:bot-1",
      "dashboard:*",
      "messenger:page-1",
    ]);
    expect(DIRECT_CHANNEL_ACCOUNT).toBe("*");
  });

  it("carries the owner agent name for bound endpoints", () => {
    const byKey = Object.fromEntries(slots().map((slot) => [slot.key, slot]));

    expect(byKey["whatsapp:session-1"].ownerAgentId).toBe("agent-1");
    expect(byKey["whatsapp:session-1"].ownerAgentName).toBe("ياسمين");
    expect(byKey["messenger:page-1"].ownerAgentName).toBe("سارة");
    expect(byKey["whatsapp:session-2"].ownerAgentId).toBeNull();
    expect(byKey["dashboard:*"].ownerAgentId).toBeNull();
  });

  it("keeps the reply switch state of an existing binding", () => {
    const byKey = Object.fromEntries(slots().map((slot) => [slot.key, slot]));

    expect(byKey["telegram:bot-1"].isActive).toBe(false);
    expect(byKey["whatsapp:session-1"].isActive).toBe(true);
  });

  it("falls back to the channel label when the account is not listed", () => {
    const orphan = buildChannelSlots({
      channels,
      accounts: [],
      bindings: [{ channel: "whatsapp", account_id: "gone", agent_id: "agent-1", is_active: true }],
    });

    expect(orphan.find((slot) => slot.key === "whatsapp:gone")?.label).toBe("واتساب");
  });
});

describe("splitSlotsForAgent", () => {
  it("splits endpoints into mine, free, and someone else's", () => {
    const { bound, available, taken } = splitSlotsForAgent(slots(), "agent-1");

    expect(bound.map((slot) => slot.key)).toEqual(["whatsapp:session-1", "telegram:bot-1"]);
    expect(available.map((slot) => slot.key)).toEqual(["whatsapp:session-2", "dashboard:*"]);
    expect(taken.map((slot) => slot.key)).toEqual(["messenger:page-1"]);
  });

  it("returns free endpoints as available and other agents' as taken", () => {
    const { bound, available, taken } = splitSlotsForAgent(slots(), "agent-3");

    expect(bound).toHaveLength(0);
    expect(available).toHaveLength(2);
    expect(taken).toHaveLength(3);
  });
});

describe("mergeAgentBindings", () => {
  it("keeps other agents' bindings while adding mine", () => {
    const desired = [
      { channel: "whatsapp", accountId: "session-2", isActive: true },
    ];

    const payload = mergeAgentBindings(bindings, "agent-1", desired);

    expect(payload).toEqual([
      { channel: "messenger", account_id: "page-1", agent_id: "agent-2", is_active: true },
      { channel: "whatsapp", account_id: "session-2", agent_id: "agent-1", is_active: true },
    ]);
  });

  it("detaches only the endpoints removed from my list", () => {
    const payload = mergeAgentBindings(bindings, "agent-1", [
      { channel: "telegram", accountId: "bot-1", isActive: false },
    ]);

    expect(payload).toEqual([
      { channel: "messenger", account_id: "page-1", agent_id: "agent-2", is_active: true },
      { channel: "telegram", account_id: "bot-1", agent_id: "agent-1", is_active: false },
    ]);
  });

  it("never produces duplicate endpoints", () => {
    const payload = mergeAgentBindings(bindings, "agent-1", [
      { channel: "whatsapp", accountId: "session-1", isActive: false },
    ]);

    const keys = payload.map((item) => `${item.channel}:${item.account_id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(payload.find((item) => item.account_id === "session-1")).toMatchObject({
      agent_id: "agent-1",
      is_active: false,
    });
  });
});

describe("slotsForAgent", () => {
  it("returns only the endpoints owned by the agent", () => {
    expect(slotsForAgent(slots(), "agent-1")).toEqual([
      { channel: "whatsapp", accountId: "session-1", isActive: true },
      { channel: "telegram", accountId: "bot-1", isActive: false },
    ]);
  });
});
