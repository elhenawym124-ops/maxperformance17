// @vitest-environment jsdom
import React from "react";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ar from "../../../locales/ar/translation.json";
import RadiologyPatientsTab from "../RadiologyPatientsTab";

vi.mock("../shared", () => ({
  api: (path: string) => `http://api.local/radiology/${path}`,
  bookingApi: (path: string) => `http://api.local/booking/${path}`,
  fetchJson: vi.fn(() => Promise.resolve([])),
  fetchIdSettings: () => Promise.resolve({}),
  formatSequentialId: () => "",
  getAuthHeaders: () => ({}),
  DEFAULT_ID_SETTINGS: {},
  MODAL_INPUT_CLS: "",
  MODAL_CONTENT_CLS: "",
}));
vi.mock("../../admin/booking/PatientModal", () => ({ default: () => null }));
vi.mock("../../admin/booking/PatientDetailModal", () => ({ default: () => null }));

// Same escaping option as the app's own i18n setup.
beforeAll(() =>
  i18n.use(initReactI18next).init({
    lng: "ar",
    resources: { ar: { translation: ar } },
    interpolation: { escapeValue: false },
  }),
);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows the patient name in the merge dialog as plain text", async () => {
  const name = '<img/src="x"/onerror="alert(1)">';
  vi.stubGlobal("fetch", vi.fn(async () => ({
    json: async () => ({ success: true, total: 1, data: [{ id: "p1", firstName: name, isActive: true, createdAt: "2026-01-01" }] }),
  })));
  const { container } = render(<RadiologyPatientsTab />);

  fireEvent.click(await screen.findByTitle(i18n.t("radiology.patients.merge")));

  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector("p b")?.textContent).toContain(name);
});
