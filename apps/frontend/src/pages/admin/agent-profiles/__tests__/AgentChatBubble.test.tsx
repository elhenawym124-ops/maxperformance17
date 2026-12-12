// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach } from "vitest";
import AgentChatBubble from "../AgentChatBubble";
import AgentChatMessageBody from "../AgentChatMessageBody";

afterEach(cleanup);

const AT = "2026-12-12T15:53:08.288Z";

describe("AgentChatBubble attribution", () => {
  test("agent turn names the agent and stamps the clock", () => {
    const { container } = render(
      <AgentChatBubble
        agentName="نور"
        message={{ id: "m1", role: "agent", text: "أهلاً بك", at: AT }}
      />,
    );
    expect(screen.getByText("نور")).toBeInTheDocument();
    const time = container.querySelector("time");
    expect(time?.textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(time?.getAttribute("title")).toBeTruthy();
  });

  test("user turn is labelled as the manager, not the agent", () => {
    render(
      <AgentChatBubble
        agentName="نور"
        message={{ id: "m2", role: "user", text: "ضيف الأداة", at: AT }}
      />,
    );
    expect(screen.getByText("أنت")).toBeInTheDocument();
    expect(screen.queryByText("نور")).not.toBeInTheDocument();
  });
});

describe("AgentChatBubble system note", () => {
  test("approval outcome reads as system, not as agent speech", () => {
    render(
      <AgentChatBubble
        agentName="نور"
        message={{
          id: "m3",
          role: "note",
          text: "[بوابة الموافقات] تم اعتماد وتنفيذ الإجراء «تثبيت قاعدة تشغيلية» بنجاح.",
          at: AT,
        }}
      />,
    );
    expect(screen.getByText("النظام")).toBeInTheDocument();
    expect(screen.getByText(/بوابة الموافقات · نُفِّذت/)).toBeInTheDocument();
    expect(screen.getByText("تثبيت قاعدة تشغيلية")).toBeInTheDocument();
  });

  test("a failed approval is not dressed as success", () => {
    render(
      <AgentChatBubble
        agentName="نور"
        message={{
          id: "m4",
          role: "note",
          text: "[بوابة الموافقات] تم اعتماد «manage_agent_skill» لكن التنفيذ فشل.",
        }}
      />,
    );
    expect(screen.getByText(/بوابة الموافقات · لم تُنفَّذ/)).toBeInTheDocument();
  });
});

describe("AgentChatMessageBody bidi safety", () => {
  test("phone numbers stay LTR and monospaced inside Arabic prose", () => {
    const { container } = render(
      <AgentChatMessageBody text="الرقم بالوكيل: +20 10 93806676 ومحتاج تفعيل." />,
    );
    const runs = Array.from(container.querySelectorAll("bdi")).map((n) => n.textContent);
    expect(runs).toContain("+20 10 93806676");
    const phone = Array.from(container.querySelectorAll("bdi")).find(
      (n) => n.textContent === "+20 10 93806676",
    );
    expect(phone?.getAttribute("dir")).toBe("ltr");
    expect(phone?.className).toContain("font-mono");
  });

  test("a Latin product name is isolated as one run, spaces included", () => {
    const { container } = render(
      <AgentChatMessageBody text="محتاجة تفعيل WhatsApp Business API والـwebhook في المنصة." />,
    );
    const runs = Array.from(container.querySelectorAll("bdi")).map((n) => n.textContent);
    expect(runs).toContain("WhatsApp Business API");
    expect(runs).toContain("webhook");
  });
});
