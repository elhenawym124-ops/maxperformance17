"use strict";

const fs = require("fs");
const path = require("path");

const mockFindFirst = jest.fn();
const mockFindUnique = jest.fn();

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClientAsync: jest.fn().mockResolvedValue({
    academyCourse: { findFirst: (...args) => mockFindFirst(...args) },
    company: { findUnique: (...args) => mockFindUnique(...args) },
  }),
  safeQuery: jest.fn((fn) => fn()),
}));

const {
  handleCourseSubdomainRedirect,
  isApexHost,
  courseSlugCache,
} = require("../../middleware/courseSubdomainRedirectMiddleware");

describe("courseSubdomainRedirectMiddleware (قرار مختار 18-10)", () => {
  describe("isApexHost detection", () => {
    it("identifies apex domain as central", () => {
      expect(isApexHost("maxp.online")).toBe(true);
      expect(isApexHost("www.maxp.online")).toBe(true);
      expect(isApexHost("localhost")).toBe(true);
      expect(isApexHost("127.0.0.1")).toBe(true);
      expect(isApexHost("maxp.online:3000")).toBe(true);
    });

    it("identifies tenant subdomains as non-apex", () => {
      expect(isApexHost("max-p.maxp.online")).toBe(false);
      expect(isApexHost("swan.maxp.online")).toBe(false);
      expect(isApexHost("demo.maxp.online")).toBe(false);
      expect(isApexHost("max-p.localhost")).toBe(false);
    });
  });

  describe("handleCourseSubdomainRedirect execution", () => {
    it("redirects apex GET /portal/course/cmuzmwaxs07r2juml2v04xon5 to max-p subdomain via 302", async () => {
      const req = {
        method: "GET",
        path: "/portal/course/cmuzmwaxs07r2juml2v04xon5",
        originalUrl: "/portal/course/cmuzmwaxs07r2juml2v04xon5?utm_source=telegram&utm_content=launch-tg",
        get: jest.fn().mockReturnValue("maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).toHaveBeenCalledWith(
        302,
        "https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5?utm_source=telegram&utm_content=launch-tg"
      );
      expect(next).not.toHaveBeenCalled();
    });

    it("does NOT redirect when already on the company subdomain (no redirect loop)", async () => {
      const req = {
        method: "GET",
        path: "/portal/course/cmuzmwaxs07r2juml2v04xon5",
        originalUrl: "/portal/course/cmuzmwaxs07r2juml2v04xon5",
        get: jest.fn().mockReturnValue("max-p.maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("does NOT redirect /portal catalog route (catalog stays on apex)", async () => {
      const req = {
        method: "GET",
        path: "/portal",
        originalUrl: "/portal",
        get: jest.fn().mockReturnValue("maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("does NOT redirect /api/v1 routes", async () => {
      const req = {
        method: "GET",
        path: "/api/v1/academy/courses/cmuzmwaxs07r2juml2v04xon5/outline",
        originalUrl: "/api/v1/academy/courses/cmuzmwaxs07r2juml2v04xon5/outline",
        get: jest.fn().mockReturnValue("maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("redirects apex GET /portal/course/:id/lesson/:lessonId to company subdomain preserving full path and UTM query", async () => {
      const req = {
        method: "GET",
        path: "/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek",
        originalUrl:
          "/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek?utm_source=wa&utm_medium=share",
        get: jest.fn().mockReturnValue("maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).toHaveBeenCalledWith(
        302,
        "https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek?utm_source=wa&utm_medium=share"
      );
      expect(next).not.toHaveBeenCalled();
    });

    it("redirects apex GET /academy/course/:id/lesson/:lessonId via DB lookup and caches company slug", async () => {
      const courseId = "cmv3n73p61nqyju24fsse4a51";
      const lessonId = "cmv3nj0qw1siqju24mlcp3xba";
      courseSlugCache.delete(courseId);
      mockFindFirst.mockResolvedValueOnce({ companyId: "cmopgxu3a07i4jujj6f1oh32h" });
      mockFindUnique.mockResolvedValueOnce({ slug: "max-p" });

      const req = {
        method: "GET",
        path: `/academy/course/${courseId}/lesson/${lessonId}`,
        originalUrl: `/academy/course/${courseId}/lesson/${lessonId}?utm_source=fb`,
        get: jest.fn().mockReturnValue("maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).toHaveBeenCalledWith(
        302,
        `https://max-p.maxp.online/portal/course/${courseId}/lesson/${lessonId}?utm_source=fb`
      );
      expect(next).not.toHaveBeenCalled();
      expect(courseSlugCache.get(courseId)).toBe("max-p");
    });

    it("does NOT redirect lesson path when already on company subdomain (no redirect loop)", async () => {
      const req = {
        method: "GET",
        path: "/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek",
        originalUrl: "/portal/course/cmuzmwaxs07r2juml2v04xon5/lesson/cmuzmzb9w000pjuia7xctq1ek",
        get: jest.fn().mockReturnValue("max-p.maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("calls next() when course slug cannot be resolved on apex", async () => {
      courseSlugCache.delete("unknown-course-id");
      mockFindFirst.mockResolvedValueOnce(null);

      const req = {
        method: "GET",
        path: "/portal/course/unknown-course-id/lesson/les-1",
        originalUrl: "/portal/course/unknown-course-id/lesson/les-1",
        get: jest.fn().mockReturnValue("maxp.online"),
      };
      const res = {
        set: jest.fn(),
        redirect: jest.fn(),
      };
      const next = jest.fn();

      await handleCourseSubdomainRedirect(req, res, next);

      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(1);
    });
  });

  describe("server.js middleware mount order (ACADEMY-PREVIEW-LINK-401-1)", () => {
    it("mounts handleCourseSubdomainRedirect BEFORE app.use(globalSecurity)", () => {
      const serverSource = fs.readFileSync(
        path.resolve(__dirname, "../../server.js"),
        "utf8"
      );
      const redirectMountIndex = serverSource.indexOf(
        "app.use(handleCourseSubdomainRedirect)"
      );
      const globalSecurityMountIndex = serverSource.indexOf(
        "app.use(globalSecurity)"
      );

      expect(redirectMountIndex).toBeGreaterThan(-1);
      expect(globalSecurityMountIndex).toBeGreaterThan(-1);
      expect(redirectMountIndex).toBeLessThan(globalSecurityMountIndex);
    });
  });
});
