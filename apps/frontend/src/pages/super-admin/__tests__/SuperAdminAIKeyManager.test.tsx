// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router-dom";
import SuperAdminAIKeyManager from "../SuperAdminAIKeyManager";
import { ProviderModelPicker } from "../ProviderModelPicker";

const {
  mockUseAiProviders,
  mockUseAiKeys,
  mockUseAiDashboard,
  mockUseCreateKey,
  mockUseToggleKeyStatus,
  mockUseDeleteKey,
  mockUseTestKey,
  mockUseUpdateKey,
  mockGetProviderModels,
  mockTestKey,
} = vi.hoisted(() => ({
  mockUseAiProviders: vi.fn(),
  mockUseAiKeys: vi.fn(),
  mockUseAiDashboard: vi.fn(),
  mockUseCreateKey: vi.fn(),
  mockUseToggleKeyStatus: vi.fn(),
  mockUseDeleteKey: vi.fn(),
  mockUseTestKey: vi.fn(),
  mockUseUpdateKey: vi.fn(),
  mockGetProviderModels: vi.fn(),
  mockTestKey: vi.fn(),
}));

vi.mock("../../../hooks/useAiAdminData", () => ({
  useAiProviders: mockUseAiProviders,
  useAiKeys: mockUseAiKeys,
  useAiDashboard: mockUseAiDashboard,
  useAiGlobalConfig: () => ({
    data: { id: "cfg1", default_provider: "OPENCODE", enable_failover: true, provider_priority: ["OPENCODE", "DEEPSEEK"], settings: {}, updated_at: "" },
    isLoading: false,
  }),
  useAiKeyAlerts: () => ({
    data: { items: [], unread_count: 0, rate_limited_keys: 0, healthy_opencode_keys: 3 },
    isLoading: false,
  }),
}));

vi.mock("../../../hooks/useKeyMutations", () => ({
  useCreateKey: mockUseCreateKey,
  useToggleKeyStatus: mockUseToggleKeyStatus,
  useDeleteKey: mockUseDeleteKey,
  useTestKey: mockUseTestKey,
  useUpdateKey: mockUseUpdateKey,
  useSetProviderPriority: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateGlobalConfig: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("../../../services/aiAdminService", () => ({
  aiAdminService: {
    getProviderModels: mockGetProviderModels,
    testKey: mockTestKey,
    getKeyLogs: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

const mockProviders = [
  { name: "OPENCODE", display_name: "OpenCode Console", adapter_type: "openai_compat", base_url: "https://opencode.ai/inference/openai/v1", default_model: "deepseek-v4.1-flash", is_active: true },
  { name: "OPENAI", display_name: "OpenAI", adapter_type: "openai_compat", base_url: "https://api.openai.com/v1", default_model: "gpt-4o-mini", is_active: true },
  { name: "ANTHROPIC", display_name: "Anthropic Claude", adapter_type: "anthropic_native", base_url: "https://api.anthropic.com", default_model: "claude-sonnet-4-20250514", is_active: true },
];

const mockKeys = [
  {
    id: "k1",
    name: "Production GPT-4",
    provider: "OPENAI",
    api_key_masked: "sk-****...c123",
    key_type: "CENTRAL",
    is_active: true,
    max_requests_per_day: 1500,
    current_usage: 150,
    priority: 1,
    models: [{ id: "m1", model_name: "gpt-4o-mini", is_enabled: true }],
  },
  {
    id: "k2",
    name: "Dev Claude",
    provider: "ANTHROPIC",
    api_key_masked: "sk-****...789",
    key_type: "CENTRAL",
    is_active: false,
    max_requests_per_day: 1000,
    current_usage: 0,
    priority: 2,
    models: [],
  },
];

function buildMockMutation(overrides = {}) {
  return {
    mutate: vi.fn(),
    isPending: false,
    ...overrides,
  };
}

function renderPage() {
  return render(
    <BrowserRouter>
      <SuperAdminAIKeyManager />
    </BrowserRouter>,
  );
}

function mockDataState(providers = mockProviders, keys = mockKeys) {
  mockUseAiProviders.mockReturnValue({ data: providers, isLoading: false, error: null });
  mockUseAiKeys.mockReturnValue({ data: keys, isLoading: false, error: null });
  mockUseAiDashboard.mockReturnValue({
    data: {
      total_keys: keys.length,
      active_keys: keys.filter((k) => k.is_active).length,
      keys_by_provider: { OPENAI: 1, ANTHROPIC: 1, OPENCODE: 1 },
      keys_by_company: {},
      requests_today: 0,
      failures_today: 0,
      last_24h_success_rate: 100,
    },
    isLoading: false,
  });
  mockUseCreateKey.mockReturnValue(buildMockMutation());
  mockUseToggleKeyStatus.mockReturnValue(buildMockMutation());
  mockUseDeleteKey.mockReturnValue(buildMockMutation());
  mockUseTestKey.mockReturnValue(buildMockMutation());
  mockUseUpdateKey.mockReturnValue(buildMockMutation());
  mockGetProviderModels.mockResolvedValue({
    provider: "OPENCODE",
    source: "live",
    models: [
      { id: "big-pickle", name: "Big Pickle", type: "chat", recommended_api: "chat-completions", compatible: true, is_free: true, context_length: 200000, supports_tools: true, supports_reasoning: true, supports_vision: false },
      { id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", type: "chat", recommended_api: "chat-completions", compatible: true, is_free: false, context_length: 131072, supports_tools: true, supports_reasoning: true, supports_vision: false },
      { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", type: "chat", recommended_api: "messages", compatible: false, is_free: false, context_length: 200000, supports_tools: true, supports_reasoning: true, supports_vision: true },
    ],
  });
}

describe("SuperAdminAIKeyManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders page title in Arabic", async () => {
    mockDataState();
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("إدارة مفاتيح الذكاء الاصطناعي")).toBeInTheDocument();
    });
  });

  it("shows loading spinner initially", () => {
    mockUseAiProviders.mockReturnValue({ data: undefined, isLoading: true, error: null });
    mockUseAiKeys.mockReturnValue({ data: undefined, isLoading: true, error: null });
    mockUseAiDashboard.mockReturnValue({ data: undefined, isLoading: true });
    mockUseCreateKey.mockReturnValue(buildMockMutation());
    mockUseToggleKeyStatus.mockReturnValue(buildMockMutation());
    mockUseDeleteKey.mockReturnValue(buildMockMutation());
    mockUseTestKey.mockReturnValue(buildMockMutation());
    mockUseUpdateKey.mockReturnValue(buildMockMutation());

    renderPage();
    expect(document.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("shows error alert when API fails", async () => {
    mockUseAiProviders.mockReturnValue({ data: undefined, isLoading: false, error: new Error("Failed") });
    mockUseAiKeys.mockReturnValue({ data: undefined, isLoading: false, error: null });
    mockUseAiDashboard.mockReturnValue({ data: undefined, isLoading: false });
    mockUseCreateKey.mockReturnValue(buildMockMutation());
    mockUseToggleKeyStatus.mockReturnValue(buildMockMutation());
    mockUseDeleteKey.mockReturnValue(buildMockMutation());
    mockUseTestKey.mockReturnValue(buildMockMutation());
    mockUseUpdateKey.mockReturnValue(buildMockMutation());

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("فشل تحميل البيانات. يرجى إعادة المحاولة.")).toBeInTheDocument();
    });
  });

  it("renders key names, models preview, masked key, and status badges", async () => {
    mockDataState();
    renderPage();

    await waitFor(() => {
      expect(screen.getAllByText("Production GPT-4").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("Dev Claude").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("gpt-4o-mini")).toBeInTheDocument();
      expect(screen.getByText("sk-****...c123")).toBeInTheDocument();
      expect(screen.getAllByText("نشط").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("متوقف").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("مركزي").length).toBeGreaterThanOrEqual(2);
    });
  });

  it("shows empty state when no keys", async () => {
    mockDataState(mockProviders, []);
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("لا توجد مفاتيح مطابقة لمعايير البحث")).toBeInTheDocument();
    });
  });

  it("opens AddKeyDialog with autofill protection and model picker", async () => {
    mockDataState();
    renderPage();

    await userEvent.click(screen.getByText("إضافة مفتاح"));

    await waitFor(() => {
      expect(screen.getByText("إضافة مفتاح API جديد")).toBeInTheDocument();
    });

    const keyInput = screen.getByPlaceholderText("sk-...");
    expect(keyInput).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByText("اختر المزوّد أولاً لعرض قائمة الموديلات المتاحة")).toBeInTheDocument();
  });

  it("filters keys by search query", async () => {
    mockDataState();
    renderPage();

    const searchInput = screen.getByPlaceholderText("بحث باسم المفتاح...");
    await userEvent.type(searchInput, "Claude");

    await waitFor(() => {
      expect(screen.getAllByText("Dev Claude").length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText("Production GPT-4")).not.toBeInTheDocument();
    });
  });

  it("shows test result dialog on successful test", async () => {
    const testResult = { ok: true, latency_ms: 200, model: "gpt-4o-mini", reply: "Hello" };
    const testMutation = buildMockMutation({
      mutate: vi.fn((_keyId, { onSuccess }) => onSuccess(testResult)),
    });
    mockDataState();
    mockUseTestKey.mockReturnValue(testMutation);
    const { container } = renderPage();

    const testBtn = container.querySelector('button[title="اختبار"]') as HTMLElement;
    expect(testBtn).not.toBeNull();
    await userEvent.click(testBtn);

    expect(testMutation.mutate).toHaveBeenCalledWith("k1", expect.any(Object));
    await waitFor(() => {
      expect(screen.getByText("نتيجة الاختبار — Production GPT-4")).toBeInTheDocument();
      expect(screen.getByText("نجاح")).toBeInTheDocument();
      expect(screen.getByText("200ms")).toBeInTheDocument();
    });
  });

  it("renders unlimited badge when max_requests_per_day is 0 and defaults AddKeyDialog to unlimited", async () => {
    mockDataState(mockProviders, [
      {
        ...mockKeys[0],
        id: "k_unlim",
        name: "OpenCode Unlimited",
        provider: "OPENCODE",
        max_requests_per_day: 0,
        current_usage: 0,
      },
    ]);
    renderPage();

    await waitFor(() => {
      expect(screen.getAllByText("مفتوح").length).toBeGreaterThan(0);
    });

    await userEvent.click(screen.getByText("إضافة مفتاح"));
    const limitInput = await screen.findByPlaceholderText("مفتوح (بلا حد)");
    expect(limitInput).toHaveValue(null);
  });
});

describe("ProviderModelPicker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDataState();
  });

  afterEach(() => {
    cleanup();
  });

  it("loads live OpenCode models, filters compatible vs all, and toggles selection", async () => {
    const onChange = vi.fn();
    render(
      <ProviderModelPicker
        provider="OPENCODE"
        defaultModel="deepseek-v4.1-flash"
        selectedModels={["deepseek-v4.1-flash"]}
        onChange={onChange}
      />,
    );

    await waitFor(() => {
      expect(mockGetProviderModels).toHaveBeenCalledWith("OPENCODE", expect.any(Object));
      expect(screen.getByText("big-pickle")).toBeInTheDocument();
    });

    // Default filter is compatible: claude-sonnet-5-5 (messages API) hidden until "الكل" is clicked.
    expect(screen.queryByText("claude-sonnet-5-5")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("big-pickle"));
    expect(onChange).toHaveBeenCalledWith(["deepseek-v4.1-flash", "big-pickle"]);

    await userEvent.click(screen.getByText("الكل (3)"));
    expect(screen.getByText("claude-sonnet-5-5")).toBeInTheDocument();
    expect(screen.getByText("Anthropic API")).toBeInTheDocument();
  });

  it("supports adding custom model manually", async () => {
    const onChange = vi.fn();
    render(
      <ProviderModelPicker
        provider="OPENCODE"
        selectedModels={[]}
        onChange={onChange}
      />,
    );

    await waitFor(() => expect(mockGetProviderModels).toHaveBeenCalled());
    const input = screen.getByPlaceholderText(/إضافة موديل مخصص يدوياً/);
    await userEvent.type(input, "my-custom-model{enter}");
    expect(onChange).toHaveBeenCalledWith(["my-custom-model"]);
  });
});
