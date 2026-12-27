import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));
jest.mock("../../../services/socialPublishingService", () => ({
  createPost: jest.fn(),
  getTikTokCreatorInfo: jest.fn(),
}));
jest.mock("../MediaField", () => () => null);
jest.mock("../ScheduleFields", () => () => null);

import {
  createPost,
  getTikTokCreatorInfo,
} from "../../../services/socialPublishingService";
import ComposerCard from "../ComposerCard";
import { tiktokPrivacyLabel } from "../publishingUtils";

const mockedCreatePost = createPost as jest.Mock;
const mockedGetCreatorInfo = getTikTokCreatorInfo as jest.Mock;

const blocks = [
  {
    platform: "TIKTOK",
    available: true,
    targets: [{ ref: "open_1", name: "MaxP" }],
  },
];

const renderComposer = () =>
  render(
    <ComposerCard
      blocks={blocks as never}
      targetsLoading={false}
      onCreated={jest.fn()}
    />,
  );

beforeEach(() => {
  jest.clearAllMocks();
});

describe("ComposerCard TikTok privacy", () => {
  it("loads privacy options from creator_info after selecting a TikTok target", async () => {
    mockedGetCreatorInfo.mockResolvedValue({
      accountRef: "open_1",
      privacyLevelOptions: ["SELF_ONLY", "FOLLOWERS"],
    });
    renderComposer();

    expect(mockedGetCreatorInfo).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("خصوصية TikTok")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() =>
      expect(mockedGetCreatorInfo).toHaveBeenCalledWith("open_1"),
    );

    const select = (await screen.findByLabelText(
      "خصوصية TikTok",
    )) as HTMLSelectElement;
    await waitFor(() => expect(select.options).toHaveLength(3));

    expect(select.value).toBe("");
    expect(
      screen.getByRole("option", { name: "اختر الخصوصية" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "أنا فقط" })).toHaveValue(
      "SELF_ONLY",
    );
    expect(screen.getByRole("option", { name: "المتابعون" })).toHaveValue(
      "FOLLOWERS",
    );
    expect(screen.queryByRole("option", { name: "عام" })).not.toBeInTheDocument();
  });

  it("blocks publishing until the user chooses a privacy level, then sends it", async () => {
    mockedGetCreatorInfo.mockResolvedValue({
      accountRef: "open_1",
      privacyLevelOptions: ["FOLLOWERS", "SELF_ONLY"],
    });
    mockedCreatePost.mockResolvedValue({ id: "post_1" });
    renderComposer();

    fireEvent.change(screen.getByLabelText("نص المنشور"), {
      target: { value: "فيديو جديد" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    const select = await screen.findByLabelText("خصوصية TikTok");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));

    const publishButton = screen.getByRole("button", { name: /نشر الآن/ });
    expect(publishButton).toBeDisabled();
    fireEvent.click(publishButton);
    expect(mockedCreatePost).not.toHaveBeenCalled();
    expect(screen.getByText("اختر خصوصية منشور TikTok")).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "FOLLOWERS" } });
    expect(publishButton).not.toBeDisabled();
    fireEvent.click(publishButton);

    await waitFor(() => expect(mockedCreatePost).toHaveBeenCalledTimes(1));
    expect(mockedCreatePost).toHaveBeenCalledWith({
      body: "فيديو جديد",
      linkUrl: null,
      mediaUrls: [],
      scheduledAt: null,
      status: undefined,
      targets: [
        {
          platform: "TIKTOK",
          ref: "open_1",
          name: "MaxP",
          privacyLevel: "FOLLOWERS",
        },
      ],
    });
  });

  it("shows the creator_info error and keeps publishing blocked", async () => {
    mockedGetCreatorInfo.mockRejectedValue({
      response: { data: { error: "تعذر جلب خيارات الخصوصية من TikTok" } },
    });
    renderComposer();

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() =>
      expect(
        screen.getByText("تعذر جلب خيارات الخصوصية من TikTok"),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByLabelText("خصوصية TikTok")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("نص المنشور"), {
      target: { value: "فيديو" },
    });
    expect(screen.getByRole("button", { name: /نشر الآن/ })).toBeDisabled();
  });

  it("maps known privacy codes to Arabic and falls back to the raw code", () => {
    expect(tiktokPrivacyLabel("PUBLIC_TO_EVERYONE")).toBe("عام");
    expect(tiktokPrivacyLabel("SELF_ONLY")).toBe("أنا فقط");
    expect(tiktokPrivacyLabel("FOLLOWERS")).toBe("المتابعون");
    expect(tiktokPrivacyLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
  });
});
