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

import { toast } from "sonner";
import {
  createPost,
  getTikTokCreatorInfo,
} from "../../../services/socialPublishingService";
import ComposerCard from "../ComposerCard";
import { tiktokPrivacyLabel } from "../publishingUtils";

const mockedCreatePost = createPost as jest.Mock;
const mockedGetCreatorInfo = getTikTokCreatorInfo as jest.Mock;
const mockedToastSuccess = (toast as unknown as { success: jest.Mock }).success;

const blocks = [
  {
    platform: "TIKTOK",
    available: true,
    targets: [{ ref: "open_1", name: "MaxP" }],
  },
];

const creatorInfo = (overrides: Record<string, unknown> = {}) => ({
  accountRef: "open_1",
  displayName: "MaxP",
  nickname: "Creator Nick",
  privacyLevelOptions: ["SELF_ONLY", "FOLLOWERS", "PUBLIC_TO_EVERYONE"],
  commentDisabled: false,
  duetDisabled: false,
  stitchDisabled: false,
  maxVideoPostDurationSec: 600,
  directPostAudited: true,
  ...overrides,
});

const renderComposer = (props: Record<string, unknown> = {}) =>
  render(
    <ComposerCard
      blocks={blocks as never}
      targetsLoading={false}
      onCreated={jest.fn()}
      {...(props as never)}
    />,
  );

const selectTikTok = () => fireEvent.click(screen.getByRole("checkbox", { name: /MaxP/i }));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("ComposerCard TikTok post fields", () => {
  it("loads nickname and privacy options from creator_info with all toggles off", async () => {
    mockedGetCreatorInfo.mockResolvedValue(creatorInfo());
    renderComposer();

    expect(mockedGetCreatorInfo).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("خصوصية TikTok")).not.toBeInTheDocument();

    selectTikTok();
    await waitFor(() =>
      expect(mockedGetCreatorInfo).toHaveBeenCalledWith("open_1"),
    );

    expect(await screen.findByText("Creator Nick")).toBeInTheDocument();
    const select = (await screen.findByLabelText(
      "خصوصية TikTok",
    )) as HTMLSelectElement;
    await waitFor(() => expect(select.options).toHaveLength(4));
    expect(select.value).toBe("");
    expect(screen.getByRole("option", { name: "أنا فقط" })).toHaveValue("SELF_ONLY");
    expect(screen.getByRole("option", { name: "المتابعون" })).toHaveValue("FOLLOWERS");
    expect(screen.getByRole("option", { name: "عام" })).toHaveValue("PUBLIC_TO_EVERYONE");

    expect(screen.getByLabelText("السماح بالتعليقات")).not.toBeChecked();
    expect(screen.getByLabelText("السماح بالتعليقات")).not.toBeDisabled();
    expect(screen.getByLabelText("Duet")).not.toBeChecked();
    expect(screen.getByLabelText("Stitch")).not.toBeChecked();
    expect(screen.getByLabelText("محتوى إعلاني")).not.toBeChecked();
    expect(screen.queryByLabelText(/علامتي التجارية/)).not.toBeInTheDocument();
  });

  it("disables comment/duet/stitch toggles that creator_info says are disabled", async () => {
    mockedGetCreatorInfo.mockResolvedValue(
      creatorInfo({ commentDisabled: true, duetDisabled: true, stitchDisabled: false }),
    );
    renderComposer();
    selectTikTok();
    await screen.findByLabelText("خصوصية TikTok");

    const comments = screen.getByLabelText("السماح بالتعليقات");
    const duet = screen.getByLabelText("Duet");
    const stitch = screen.getByLabelText("Stitch");
    expect(comments).toBeDisabled();
    expect(duet).toBeDisabled();
    expect(stitch).not.toBeDisabled();
    fireEvent.click(stitch);
    expect(stitch).toBeChecked();
  });

  it("requires an advertising choice when محتوى إعلاني is on and sends publishOptions", async () => {
    mockedGetCreatorInfo.mockResolvedValue(creatorInfo());
    mockedCreatePost.mockResolvedValue({ id: "post_1" });
    renderComposer();

    fireEvent.change(screen.getByLabelText("نص المنشور"), {
      target: { value: "فيديو جديد" },
    });
    selectTikTok();
    const select = await screen.findByLabelText("خصوصية TikTok");
    await waitFor(() => expect(select).toHaveValue(""));
    fireEvent.change(select, { target: { value: "FOLLOWERS" } });

    fireEvent.click(screen.getByLabelText("محتوى إعلاني"));
    expect(screen.getByLabelText(/علامتي التجارية/)).toBeInTheDocument();
    expect(screen.getByLabelText(/محتوى مدفوع/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /نشر الآن/ })).toBeDisabled();
    expect(screen.getByText("اختر نوع المحتوى الإعلاني")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/علامتي التجارية/));
    const publishButton = screen.getByRole("button", { name: /نشر الآن/ });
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
          brandedContent: true,
          publishOptions: {
            mode: "DIRECT",
            allowComment: false,
            allowDuet: false,
            allowStitch: false,
            brandOrganic: true,
            brandContent: false,
          },
        },
      ],
    });
    expect(mockedToastSuccess).toHaveBeenCalledWith(
      expect.stringContaining("دقايق"),
    );
  });

  it("disables محتوى مدفوع with SELF_ONLY, clears it, and switches the consent", async () => {
    mockedGetCreatorInfo.mockResolvedValue(creatorInfo());
    renderComposer();
    fireEvent.change(screen.getByLabelText("نص المنشور"), {
      target: { value: "فيديو" },
    });
    selectTikTok();
    const select = await screen.findByLabelText("خصوصية TikTok");
    await waitFor(() => expect(select).toHaveValue(""));
    fireEvent.change(select, { target: { value: "FOLLOWERS" } });

    fireEvent.click(screen.getByLabelText("محتوى إعلاني"));
    const paid = screen.getByLabelText(/محتوى مدفوع/);
    expect(paid).not.toBeDisabled();
    fireEvent.click(paid);
    expect(paid).toBeChecked();
    expect(screen.getByRole("option", { name: "أنا فقط" })).toBeDisabled();
    const own = screen.getByLabelText(/علامتي التجارية/);
    fireEvent.click(own);
    expect(screen.queryByText(/محتوى ترويجي/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/شراكة مدفوعة/)).toHaveLength(2);
    fireEvent.click(own);

    const musicLink = screen.getByRole("link", {
      name: "تأكيد استخدام الموسيقى من TikTok",
    });
    expect(musicLink).toHaveAttribute(
      "href",
      "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en",
    );
    expect(musicLink.closest("p")?.textContent).toBe(
      "بالنشر أنت توافق على سياسة المحتوى المدفوع وتأكيد استخدام الموسيقى من TikTok",
    );
    expect(
      screen.getByRole("link", { name: "سياسة المحتوى المدفوع" }),
    ).toHaveAttribute(
      "href",
      "https://www.tiktok.com/legal/page/global/bc-policy/en",
    );

    fireEvent.change(select, { target: { value: "SELF_ONLY" } });
    expect(screen.getByLabelText(/محتوى مدفوع/)).toBeDisabled();
    expect(screen.getByLabelText(/محتوى مدفوع/)).not.toBeChecked();
    expect(
      screen.getByText('المحتوى المدفوع غير متاح مع خصوصية "أنا فقط"'),
    ).toBeInTheDocument();
    const musicLinkAfter = screen.getByRole("link", {
      name: "تأكيد استخدام الموسيقى من TikTok",
    });
    expect(musicLinkAfter.closest("p")?.textContent).toBe(
      "بالنشر أنت توافق على تأكيد استخدام الموسيقى من TikTok",
    );
    expect(
      screen.queryByRole("link", { name: "سياسة المحتوى المدفوع" }),
    ).not.toBeInTheDocument();
  });

  it("previews the video and blocks publishing when its duration exceeds the limit", async () => {
    mockedGetCreatorInfo.mockResolvedValue(
      creatorInfo({ maxVideoPostDurationSec: 60 }),
    );
    renderComposer({ initialMedia: ["https://maxp.online/uploads/a.mp4"] });
    selectTikTok();
    const select = await screen.findByLabelText("خصوصية TikTok");
    await waitFor(() => expect(select).toHaveValue(""));
    fireEvent.change(select, { target: { value: "FOLLOWERS" } });

    const video = document.querySelector("video") as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveAttribute("src", "https://maxp.online/uploads/a.mp4");

    Object.defineProperty(video, "duration", { value: 75, configurable: true });
    fireEvent.loadedMetadata(video);
    await waitFor(() =>
      expect(
        screen.getAllByText("مدة الفيديو تتجاوز حد TikTok (60 ثانية)").length,
      ).toBeGreaterThan(0),
    );
    expect(screen.getByRole("button", { name: /نشر الآن/ })).toBeDisabled();

    Object.defineProperty(video, "duration", { value: 30, configurable: true });
    fireEvent.loadedMetadata(video);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /نشر الآن/ })).not.toBeDisabled(),
    );
  });

  it("defaults to draft when directPostAudited is false and sends no privacy", async () => {
    mockedGetCreatorInfo.mockResolvedValue(
      creatorInfo({ directPostAudited: false }),
    );
    mockedCreatePost.mockResolvedValue({ id: "post_draft" });
    renderComposer();

    fireEvent.change(screen.getByLabelText("نص المنشور"), {
      target: { value: "فيديو" },
    });
    selectTikTok();
    const draftMode = (await screen.findByLabelText(
      "مسودة في تيك توك",
    )) as HTMLInputElement;
    expect(draftMode).toBeChecked();
    expect(screen.getByLabelText("نشر مباشر")).not.toBeChecked();
    expect(
      screen.getByText(
        "هيوصلك إشعار في تطبيق تيك توك تكمّل منه النشر وتكتب الوصف",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("خصوصية TikTok")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("السماح بالتعليقات")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Duet")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Stitch")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("محتوى إعلاني")).not.toBeInTheDocument();
    expect(screen.queryByText(/بالنشر أنت توافق/)).not.toBeInTheDocument();

    const publishButton = screen.getByRole("button", { name: /نشر الآن/ });
    await waitFor(() => expect(publishButton).not.toBeDisabled());
    fireEvent.click(publishButton);
    await waitFor(() => expect(mockedCreatePost).toHaveBeenCalledTimes(1));
    const payload = mockedCreatePost.mock.calls[0][0];
    expect(payload.targets[0]).not.toHaveProperty("privacyLevel");
    expect(payload.targets[0]).not.toHaveProperty("brandedContent");
    expect(payload.targets[0].publishOptions).toEqual({
      mode: "DRAFT",
      allowComment: false,
      allowDuet: false,
      allowStitch: false,
      brandOrganic: false,
      brandContent: false,
    });
    expect(mockedToastSuccess).toHaveBeenCalledWith(
      "تم إرسال المسودة، كمّل من تطبيق تيك توك",
    );
  });

  it("defaults to direct when directPostAudited is true and hides the audit warning", async () => {
    mockedGetCreatorInfo.mockResolvedValue(
      creatorInfo({ directPostAudited: true }),
    );
    renderComposer();
    selectTikTok();

    const directMode = (await screen.findByLabelText(
      "نشر مباشر",
    )) as HTMLInputElement;
    expect(directMode).toBeChecked();
    expect(screen.getByLabelText("مسودة في تيك توك")).not.toBeChecked();
    expect(await screen.findByLabelText("خصوصية TikTok")).toBeInTheDocument();
    expect(
      screen.queryByText('للحسابات الخاصة وبخصوصية "أنا فقط" بس، لحد موافقة TikTok'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        "هيوصلك إشعار في تطبيق تيك توك تكمّل منه النشر وتكتب الوصف",
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "تأكيد استخدام الموسيقى من TikTok" }),
    ).toBeInTheDocument();
  });

  it("keeps direct mode selectable before audit with a private-only warning", async () => {
    mockedGetCreatorInfo.mockResolvedValue(
      creatorInfo({ directPostAudited: false }),
    );
    renderComposer();
    fireEvent.change(screen.getByLabelText("نص المنشور"), {
      target: { value: "فيديو" },
    });
    selectTikTok();
    await screen.findByLabelText("مسودة في تيك توك");
    expect(screen.queryByLabelText("خصوصية TikTok")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("نشر مباشر"));
    expect(
      screen.getByText('للحسابات الخاصة وبخصوصية "أنا فقط" بس، لحد موافقة TikTok'),
    ).toBeInTheDocument();
    const select = await screen.findByLabelText("خصوصية TikTok");
    expect(select).toHaveValue("");
    expect(
      screen.getByRole("link", { name: "تأكيد استخدام الموسيقى من TikTok" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /نشر الآن/ })).toBeDisabled();

    fireEvent.change(select, { target: { value: "FOLLOWERS" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /نشر الآن/ })).not.toBeDisabled(),
    );

    fireEvent.click(screen.getByLabelText("مسودة في تيك توك"));
    expect(screen.queryByLabelText("خصوصية TikTok")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "تأكيد استخدام الموسيقى من TikTok" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /نشر الآن/ })).not.toBeDisabled();
  });

  it("renders separate settings for each selected TikTok account with one video preview", async () => {
    mockedGetCreatorInfo.mockImplementation(async (ref: string) =>
      ref === "open_1"
        ? creatorInfo({ accountRef: "open_1", nickname: "Alpha" })
        : creatorInfo({ accountRef: "open_2", nickname: "Beta" }),
    );
    const twoTargets = [
      {
        platform: "TIKTOK",
        available: true,
        targets: [
          { ref: "open_1", name: "First" },
          { ref: "open_2", name: "Second" },
        ],
      },
    ];
    render(
      <ComposerCard
        blocks={twoTargets as never}
        targetsLoading={false}
        initialMedia={["https://maxp.online/uploads/a.mp4"]}
        onCreated={jest.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /First/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Second/i }));
    expect(await screen.findByText("Alpha")).toBeInTheDocument();
    expect(await screen.findByText("Beta")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByLabelText("خصوصية TikTok")).toHaveLength(2),
    );
    expect(document.querySelectorAll("video")).toHaveLength(1);
    expect(screen.getAllByLabelText("نشر مباشر")).toHaveLength(2);
    expect(mockedGetCreatorInfo).toHaveBeenCalledWith("open_1");
    expect(mockedGetCreatorInfo).toHaveBeenCalledWith("open_2");
  });

  it("shows the creator_info error and keeps publishing blocked", async () => {
    mockedGetCreatorInfo.mockRejectedValue({
      response: { data: { error: "تعذر جلب خيارات الخصوصية من TikTok" } },
    });
    renderComposer();

    selectTikTok();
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
