import { screen, within } from "@testing-library/react";

/**
 * Queries for StorefrontPageSectionsEditor. It renders ~4000 nodes, and there
 * jsdom needs about 11 s for one getByRole with a name and 16 s for one
 * getByLabelText. These match the same visible names without that scan.
 */
type Label = string | RegExp;

const matches = (label: Label, text: string | null) =>
  typeof label === "string" ? text?.trim() === label : label.test(text ?? "");

/** Form fields and icon buttons by <label> text or aria-label. */
export const getFields = (
  label: Label,
  scope: Element = document.body,
): HTMLElement[] => {
  const byAriaLabel = Array.from(
    scope.querySelectorAll<HTMLElement>("[aria-label]"),
  ).filter((element) => matches(label, element.getAttribute("aria-label")));
  const byLabelElement = Array.from(scope.querySelectorAll("label"))
    .filter((element) => matches(label, element.textContent))
    .flatMap((element) => element.control ?? []);
  const fields = [...new Set([...byAriaLabel, ...byLabelElement])];

  if (fields.length === 0) {
    throw new Error(`No field labelled ${label}`);
  }
  return fields;
};

export const getField = (label: Label, scope?: Element): HTMLElement => {
  const fields = getFields(label, scope);
  if (fields.length > 1) {
    throw new Error(`${fields.length} fields labelled ${label}`);
  }
  return fields[0]!;
};

export const getButton = (text: Label) =>
  screen.getByText(text, { selector: "button" });

/** A page name is on three buttons (shortcut, map card, tab); use its tab. */
export const getPageTab = (label: string) =>
  within(screen.getByText("اختيار الصفحة").parentElement!).getByRole("button", {
    name: new RegExp(`^${label} \\(\\d+\\)`),
  });

/** The card of one section, found by its key and not by its editable label. */
export const getSectionCard = (sectionType: string) =>
  screen
    .getByText(new RegExp(`^المفتاح: ${sectionType}( •|$)`))
    .closest(".rounded-xl")!;
