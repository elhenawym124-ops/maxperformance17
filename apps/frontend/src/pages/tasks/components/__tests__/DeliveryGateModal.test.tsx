// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { DeliveryGateModal } from "../DeliveryGateModal";

afterEach(cleanup);

const open = (priority: string) => {
  const onSubmit = vi.fn(async () => {});
  const { container } = render(
    <DeliveryGateModal isOpen onClose={() => {}} onSubmit={onSubmit} task={{ id: "t1", title: "ترتيب المخزن", priority }} />
  );
  return { onSubmit, form: container.querySelector("form") as HTMLFormElement };
};

describe("DeliveryGateModal", () => {
  it.each(["medium", "high", "urgent"])("lets a %s priority task be delivered with the change type alone", async (priority) => {
    const { onSubmit, form } = open(priority);
    expect(screen.queryByText("إيه الناقص للتسليم:")).toBeNull();
    fireEvent.submit(form);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });
});
