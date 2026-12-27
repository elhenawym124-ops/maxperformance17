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
  it("lets a medium priority task be delivered without a page link or a commit", async () => {
    const { onSubmit, form } = open("medium");
    expect(screen.queryByText("إيه الناقص للتسليم:")).toBeNull();
    fireEvent.submit(form);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it("still asks a high priority task for its numbers, but not for a link", () => {
    open("high");
    const banner = screen.getByText("إيه الناقص للتسليم:").parentElement as HTMLElement;
    expect(banner.textContent).toContain("الأرقام قبل / بعد");
    expect(banner.textContent).not.toContain("لينك");
  });
});
