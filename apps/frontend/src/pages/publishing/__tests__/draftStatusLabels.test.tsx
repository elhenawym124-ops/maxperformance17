import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));
jest.mock("../../../services/socialPublishingService", () => ({
  updatePost: jest.fn(),
}));

import PostDetailDrawer from "../PostDetailDrawer";
import PostsTable from "../PostsTable";
import {
  isTikTokDraftPost,
  isTikTokDraftTarget,
} from "../publishingUtils";

const draftTarget = {
  id: "t1",
  platform: "TIKTOK" as const,
  targetRef: "open_1",
  targetName: "MaxP",
  privacyLevel: null,
  publishOptions: {
    mode: "DRAFT" as const,
    allowComment: false,
    allowDuet: false,
    allowStitch: false,
    brandOrganic: false,
    brandContent: false,
  },
  status: "PUBLISHED" as const,
  externalId: "pub_1",
  permalink: null,
  errorMessage: null,
  attempts: 1,
  publishedAt: "2026-12-27T00:00:00.000Z",
};

const draftPost = {
  id: "post_1",
  body: "فيديو",
  linkUrl: null,
  mediaUrls: [],
  status: "PUBLISHED" as const,
  scheduledAt: null,
  publishedAt: "2026-12-27T00:00:00.000Z",
  createdAt: "2026-12-27T00:00:00.000Z",
  targets: [draftTarget],
};

describe("TikTok draft status labels", () => {
  it("detects draft targets and draft posts from publishOptions.mode", () => {
    expect(isTikTokDraftTarget(draftTarget)).toBe(true);
    expect(isTikTokDraftPost(draftPost)).toBe(true);
    expect(
      isTikTokDraftTarget({
        ...draftTarget,
        publishOptions: { ...draftTarget.publishOptions, mode: "DIRECT" },
      }),
    ).toBe(false);
    expect(
      isTikTokDraftTarget({ ...draftTarget, publishOptions: undefined }),
    ).toBe(false);
  });

  it("shows وصلت كمسودة instead of منشور in the posts table", () => {
    render(
      <PostsTable
        posts={[draftPost]}
        pagination={null}
        loading={false}
        statusFilter="ALL"
        onStatusFilterChange={jest.fn()}
        onOpen={jest.fn()}
        onAction={jest.fn()}
        actionId={null}
        onPageChange={jest.fn()}
      />,
    );

    expect(screen.getByText("وصلت كمسودة")).toBeInTheDocument();
    expect(screen.queryByText("منشور", { selector: "span" })).not.toBeInTheDocument();
  });

  it("shows وصلت كمسودة in the post details header and target", () => {
    render(<PostDetailDrawer post={draftPost} onClose={jest.fn()} />);

    expect(screen.getAllByText("وصلت كمسودة")).toHaveLength(2);
    expect(screen.queryByText("منشور", { selector: "span" })).not.toBeInTheDocument();
  });
});
