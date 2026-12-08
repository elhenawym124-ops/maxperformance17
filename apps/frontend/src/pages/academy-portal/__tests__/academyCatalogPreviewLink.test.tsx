// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AcademyCatalogPublicPage, { getLessonUrl } from "../AcademyCatalogPublicPage";

vi.mock("../../../hooks/useCompanyBranding", () => ({
  useCompanyBranding: () => ({
    logo: null,
    name: "MaxP",
    accent: "",
    loading: false,
  }),
}));

const MOCK_COURSES = [
  {
    id: "cmv3n73p61nqyju24fsse4a51",
    title: "خبير 01 — افتح متجرك",
    description: "كورس تطبيقي",
    price: 0,
    freePreviewLessons: 2,
    thumbnailUrl: null,
    modules: [
      {
        id: "mod-1",
        title: "الوحدة 1",
        lessons: [
          {
            id: "cmv3nj0qw1siqju24mlcp3xba",
            title: "الدرس 1",
            isFreePreview: true,
            durationMin: 2,
          },
        ],
      },
    ],
  },
  {
    id: "cmuzmwaxs07r2juml2v04xon5",
    title: "كورس MaxP — من أول إعلان لأول نظام",
    description: "كورس مدفوع",
    price: 500,
    freePreviewLessons: 2,
    thumbnailUrl: null,
    modules: [
      {
        id: "mod-2",
        title: "الأساس",
        lessons: [
          {
            id: "cmuzmzb9w000pjuia7xctq1ek",
            title: "الدرس 1",
            isFreePreview: true,
            durationMin: 6,
          },
        ],
      },
    ],
  },
];

describe("AcademyCatalogPublicPage lesson preview links (ACADEMY-PREVIEW-LINK-401-1)", () => {
  const originalLocation = window.location;

  const mockHostname = (hostname: string) => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        hostname,
        reload: vi.fn(),
      },
    });
  };

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: async () => ({ success: true, courses: MOCK_COURSES }),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
  });

  describe("getLessonUrl helper", () => {
    it("returns absolute company subdomain URL on apex hosts", () => {
      expect(
        getLessonUrl(
          "cmuzmwaxs07r2juml2v04xon5",
          "cmuzmzb9w000pjuia7xctq1ek",
          undefined,
          "maxp.online",
        ),
      ).toBe(
        "https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek",
      );

      expect(
        getLessonUrl("course-2", "lesson-2", "swan", "www.maxp.online"),
      ).toBe("https://swan.maxp.online/portal/course/course-2/lesson/lesson-2");
    });

    it("returns relative URL on company subdomain and non-apex hosts", () => {
      expect(
        getLessonUrl(
          "cmuzmwaxs07r2juml2v04xon5",
          "cmuzmzb9w000pjuia7xctq1ek",
          "max-p",
          "max-p.maxp.online",
        ),
      ).toBe(
        "/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek",
      );

      expect(
        getLessonUrl("course-2", "lesson-2", "swan", "localhost"),
      ).toBe("/portal/course/course-2/lesson/lesson-2");
    });
  });

  describe("Rendered preview anchors", () => {
    it("renders absolute company subdomain hrefs for all preview links on apex (maxp.online)", async () => {
      mockHostname("maxp.online");

      render(
        <MemoryRouter>
          <AcademyCatalogPublicPage />
        </MemoryRouter>,
      );

      const previewLinks = await waitFor(() =>
        screen.getAllByRole("link", { name: /معاينة/ }),
      );

      expect(previewLinks).toHaveLength(2);
      expect(previewLinks[0].getAttribute("href")).toBe(
        "https://max-p.maxp.online/portal/course/cmv3n73p61nqyju24fsse4a51/lesson/cmv3nj0qw1siqju24mlcp3xba",
      );
      expect(previewLinks[1].getAttribute("href")).toBe(
        "https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek",
      );
    });

    it("renders relative hrefs for preview links on company subdomain (max-p.maxp.online)", async () => {
      mockHostname("max-p.maxp.online");

      render(
        <MemoryRouter>
          <AcademyCatalogPublicPage />
        </MemoryRouter>,
      );

      const previewLinks = await waitFor(() =>
        screen.getAllByRole("link", { name: /معاينة/ }),
      );

      expect(previewLinks).toHaveLength(2);
      expect(previewLinks[0].getAttribute("href")).toBe(
        "/portal/course/cmv3n73p61nqyju24fsse4a51/lesson/cmv3nj0qw1siqju24mlcp3xba",
      );
      expect(previewLinks[1].getAttribute("href")).toBe(
        "/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek",
      );
    });
  });
});
