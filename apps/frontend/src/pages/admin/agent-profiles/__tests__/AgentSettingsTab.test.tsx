import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AgentSettingsTab from "../AgentSettingsTab";

const mockT = (key: string, fallback?: string) => fallback || key;
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
}));

const baseProps = {
  editing: false,
  draftName: "سارة",
  setDraftName: jest.fn(),
  draftDescription: "وصف",
  setDraftDescription: jest.fn(),
  draftConfig: { soul_tone: "friendly", reasoning_effort: "none" },
  setDraftConfig: jest.fn(),
  draftFiles: { "PERSONA.md": "تعليمات" },
  setDraftFiles: jest.fn(),
  personaIsCustom: true,
};

describe("AgentSettingsTab", () => {
  afterEach(() => jest.clearAllMocks());

  test("offers an edit action in read mode", async () => {
    const user = userEvent.setup();
    const onEdit = jest.fn();
    render(<AgentSettingsTab {...baseProps} onEdit={onEdit} />);

    await user.click(screen.getByRole("button", { name: "تعديل" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  test("shows save and discard controls while editing", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn();
    const onDiscard = jest.fn();
    render(
      <AgentSettingsTab
        {...baseProps}
        editing
        hasUnsavedChanges
        profileSaving={false}
        onSave={onSave}
        onDiscard={onDiscard}
      />,
    );

    await user.click(screen.getByRole("button", { name: /حفظ/ }));
    await user.click(screen.getByRole("button", { name: /تراجع/ }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  test("disables saving until the draft changes", () => {
    render(
      <AgentSettingsTab
        {...baseProps}
        editing
        hasUnsavedChanges={false}
        profileSaving={false}
        onSave={jest.fn()}
        onDiscard={jest.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /حفظ/ })).toBeDisabled();
  });
});
