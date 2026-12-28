// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach } from "vitest";
import AgentChatBubble from "../AgentChatBubble";
import AgentChatMessageBody from "../AgentChatMessageBody";
import { extractQuickActions } from "../../../../components/unified-agent-chat/roleStarters";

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

describe("AgentChatMessageBody brackets and figures", () => {
  const runsOf = (text: string) => {
    const { container } = render(<AgentChatMessageBody text={text} />);
    expect(container.textContent).toBe(text);
    return Array.from(container.querySelectorAll("bdi")).map((n) => n.textContent);
  };

  test("a closing bracket stays with the Arabic text that opened it", () => {
    expect(runsOf("كلها على تيك توك (3) وتليجرام (3)؛ مفيش نشر.")).toEqual(["3", "3"]);
    expect(runsOf("قناة (MaxP Social) مربوطة")).toEqual(["MaxP Social"]);
    expect(runsOf("(3) WhatsApp Business")).toEqual(["3", "WhatsApp Business"]);
  });

  test("a bracket opened inside the run stays in the run", () => {
    expect(runsOf("استخدم fn(x) هنا")).toEqual(["fn(x)"]);
  });

  test("sentence punctuation is not pulled into the figure", () => {
    expect(runsOf("بنسبة نجاح 66.67%.")).toEqual(["66.67%"]);
  });

  test("a figure is never split at its own separators", () => {
    expect(runsOf("المبيعات 1,250,000.50 جنيه يوم 2026-12-20، تمام")).toEqual([
      "1,250,000.50",
      "2026-12-20",
    ]);
    expect(runsOf("افتح https://maxp.online/admin/ai-hub?tab=tools وشوف")).toEqual([
      "https://maxp.online/admin/ai-hub?tab=tools",
    ]);
    expect(runsOf("مربوط بـ API؟ أو API?")).toEqual(["API", "API"]);
  });

  test("a sign stays attached to its figure", () => {
    expect(runsOf("نزلت -5% في الطلب #1234 من 5-10")).toEqual(["-5%", "#1234", "5-10"]);
  });
});

describe("AgentChatMessageBody blocks", () => {
  test("a pipe table renders as a table, never as raw pipes", () => {
    const { container } = render(
      <AgentChatMessageBody
        text={[
          "الحالة:",
          "| القناة | مربوطة؟ | السبب |",
          "|---|:---:|---|",
          "| فيسبوك (5 صفحات) | أيوه | **توكن** باطل |",
          "| يوتيوب | أيوه |",
          "",
          "بعد الجدول",
        ].join("\n")}
      />,
    );
    expect(container.querySelectorAll("th")).toHaveLength(3);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
    // A short row is padded, so columns never shift.
    expect(container.querySelectorAll("tbody td")).toHaveLength(6);
    expect(container.querySelector("td strong")?.textContent).toBe("توكن");
    expect(container.textContent).not.toContain("|");
    expect(container.textContent).toContain("بعد الجدول");
  });

  test("a pipe in prose is not a table", () => {
    const { container } = render(<AgentChatMessageBody text={"نعم | لا\nسطر عادي"} />);
    expect(container.querySelector("table")).toBeNull();
    expect(container.textContent).toContain("نعم | لا");
  });

  test("numbered lines become one list and keep their numbering after a gap", () => {
    const { container } = render(
      <AgentChatMessageBody text={"1. فيسبوك\n2. إنستجرام\n- نقطة\n3. يوتيوب"} />,
    );
    const ordered = Array.from(container.querySelectorAll("ol"));
    expect(ordered.map((ol) => ol.querySelectorAll("li").length)).toEqual([2, 1]);
    expect(ordered.map((ol) => ol.getAttribute("start"))).toEqual(["1", "3"]);
    expect(container.querySelectorAll("ul li")).toHaveLength(1);
  });

  test("a year at the start of a line is not a list item", () => {
    const { container } = render(<AgentChatMessageBody text="2026. سنة جديدة" />);
    expect(container.querySelector("ol")).toBeNull();
  });

  test("markdown links and report images render safely while javascript links are ignored", () => {
    const { container } = render(
      <AgentChatMessageBody
        text={
          "![تقرير سوان](https://maxp.online/uploads/reports/swan.png)\n" +
          "[تحميل PDF](https://maxp.online/uploads/reports/swan.pdf)\n" +
          "[خطر](javascript:alert(1))"
        }
      />,
    );
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://maxp.online/uploads/reports/swan.png");
    const links = Array.from(container.querySelectorAll("a"));
    expect(links.some((a) => a.getAttribute("href") === "https://maxp.online/uploads/reports/swan.pdf")).toBe(true);
    expect(links.some((a) => (a.getAttribute("href") || "").startsWith("javascript:"))).toBe(false);
  });

  test("a bare link opens, and is not offered as an option to pick", () => {
    const url = "https://maxp.online/settings/storefront/editor?draft=1&theme=atelier-chronos";
    const text = `المسودة جاهزة:\n${url}\nراجعها (${url}). ننشر؟`;
    const { container } = render(<AgentChatMessageBody text={text} />);
    const links = Array.from(container.querySelectorAll("a"));
    expect(links.map((a) => a.getAttribute("href"))).toEqual([url, url]);
    expect(container.textContent).toContain(`(${url}). ننشر؟`);
    expect(extractQuickActions(text)).toEqual([]);
    expect(extractQuickActions("collections_followup — ترتيب المتأخرات\nأبدأ؟")).toHaveLength(1);
  });

  test("a link opens however the agent wrote it", () => {
    const hrefs = (text: string) => {
      const { container } = render(<AgentChatMessageBody text={text} />);
      return Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    };
    expect(hrefs("**https://maxp.online/orders**")).toEqual(["https://maxp.online/orders"]);
    expect(hrefs("افتح `https://maxp.online/orders`")).toEqual(["https://maxp.online/orders"]);
    expect(hrefs("- المتجر: swfy.maxp.online/shop، تمام")).toEqual(["https://swfy.maxp.online/shop"]);
    expect(hrefs("**[الطلبات](https://maxp.online/orders)**")).toEqual(["https://maxp.online/orders"]);
    expect(hrefs("راسلنا على help@maxp.online أو `npm run dev` أو 1.5 جنيه")).toEqual([]);
  });
});
