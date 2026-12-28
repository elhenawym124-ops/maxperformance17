// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { TaskWebhookDeliveriesList } from "../components/TaskWebhookDeliveriesList";
import type { WebhookDelivery } from "../types/taskIntegrationTypes";

afterEach(cleanup);

const show = (total: number) => {
  const onLoadMore = vi.fn();
  render(
    <TaskWebhookDeliveriesList
      webhookId="w1"
      deliveries={[{ id: "d1", event: "task.created", success: true, createdAt: "2026-12-28T00:00:00Z" } as WebhookDelivery]}
      total={total}
      loading={false}
      filter="all"
      retryingDeliveryId={null}
      onFilterChange={vi.fn()}
      onRetryDelivery={vi.fn()}
      onLoadMore={onLoadMore}
      onCopySecret={vi.fn()}
    />
  );
  return onLoadMore;
};

it("loads the rest of the log when there is more than one page", () => {
  const onLoadMore = show(45);
  fireEvent.click(screen.getByText("عرض المزيد"));
  expect(onLoadMore).toHaveBeenCalledTimes(1);
});

it("has nothing more to load when all rows are shown", () => {
  show(1);
  expect(screen.queryByText("عرض المزيد")).toBeNull();
});
