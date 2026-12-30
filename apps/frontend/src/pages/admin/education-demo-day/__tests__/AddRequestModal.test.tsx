// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddRequestModal } from "../AddRequestModal";

afterEach(cleanup);

it("names what is missing, saves once, and stays open with the text when saving fails", async () => {
  const onClose = vi.fn();
  const onCreateRequest = vi.fn().mockRejectedValueOnce(new Error("الشبكة")).mockResolvedValue(undefined);
  render(<AddRequestModal branches={[]} onClose={onClose} onCreateRequest={onCreateRequest} />);
  const save = screen.getByRole("button", { name: "حفظ" });

  fireEvent.click(save);
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  expect(onCreateRequest).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("اسم الطفل *"), { target: { value: "مريم" } });
  fireEvent.change(screen.getByLabelText("رقم الهاتف *"), { target: { value: "٠١٠٠٠٠٠٠١٩٩" } });
  fireEvent.click(save);
  fireEvent.click(save);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("الشبكة"));
  expect(onCreateRequest).toHaveBeenCalledTimes(1);
  expect(onCreateRequest.mock.calls[0][0]).toMatchObject({ phone: "01000000199", locationPreference: "ANY" });
  expect(onClose).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});
