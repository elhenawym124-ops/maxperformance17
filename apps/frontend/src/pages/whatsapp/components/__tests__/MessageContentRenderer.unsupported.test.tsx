/* @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, defaultVal?: any) => (typeof defaultVal === "string" ? defaultVal : key),
  }),
  initReactI18next: {
    type: "3rdParty",
    init: () => {},
  },
}));

import { MessageContentRenderer } from "../message-bubble/MessageContentRenderer";

const baseMessage = {
  id: "msg-unsupported-1",
  messageId: "wamid.unsupported.album",
  remoteJid: "201016753006@s.whatsapp.net",
  fromMe: false,
  messageType: "UNSUPPORTED",
  content:
    '{"from":"201016753006","errors":[{"code":131051}],"type":"unsupported","unsupported":{"type":"album","raw_type":"album"}}',
  mediaUrl: null,
  mediaType: null,
  mediaFileName: null,
  quotedMessageId: null,
  quotedContent: null,
  status: "DELIVERED",
  timestamp: "2026-12-01T16:21:59.265Z",
  isAIResponse: false,
  aiConfidence: null,
};

const renderMessage = (message: Record<string, unknown>) =>
  render(
    <MessageContentRenderer
      message={message as any}
      effectiveMediaUrl={null}
      onOpenPreview={() => undefined}
      copiedCode={null}
      onCopyCode={() => undefined}
    />,
  );

describe("MessageContentRenderer unsupported messages", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows a friendly placeholder for album payloads instead of the raw JSON", () => {
    renderMessage({
      ...baseMessage,
      metadata: JSON.stringify({
        type: "unsupported",
        unsupported: { type: "album", raw_type: "album" },
      }),
    });

    expect(screen.getByText("رسالة غير مدعومة من واتساب")).toBeInTheDocument();
    expect(screen.getByText(/ألبوم صور/)).toBeInTheDocument();
    expect(screen.queryByText(/"unsupported"/)).not.toBeInTheDocument();
    expect(screen.queryByText(/"from"/)).not.toBeInTheDocument();
  });

  it("keeps legacy raw payloads hidden even when metadata is missing", () => {
    renderMessage({
      ...baseMessage,
      metadata: null,
    });

    expect(screen.getByText("رسالة غير مدعومة من واتساب")).toBeInTheDocument();
    expect(screen.queryByText(/"errors"/)).not.toBeInTheDocument();
  });

  it("labels view-once envelopes from metadata objects", () => {
    renderMessage({
      ...baseMessage,
      metadata: { unsupported: { raw_type: "view_once" } },
    });

    expect(screen.getByText(/رسالة عرض لمرة واحدة/)).toBeInTheDocument();
  });
});
