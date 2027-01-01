import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ArrowRight, Bot, Check, Eye, Layers, Loader2, MessageSquareText, Plus, Repeat2, Save, Trash2, UserRound } from "lucide-react";
import { inCompany, useCommentService } from "./useCommentService";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/textarea";

const METHODS = [
  { key: "page", icon: Layers },
  { key: "manual", icon: UserRound },
  { key: "fixed", icon: MessageSquareText },
  { key: "ai", icon: Bot },
];

const SAVED_METHODS = ["fixed", "manual", "ai"];

function parseMessages(value) {
  if (Array.isArray(value)) {
    const list = value.map(String);
    return list.length ? list : [""];
  }
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        const list = parsed.map(String);
        return list.length ? list : [""];
      }
    } catch {
      return [value];
    }
    return [value];
  }
  return [""];
}

function buildPayload(settings) {
  if (settings.responseMethod === "fixed") {
    return {
      responseMethod: "fixed",
      commentMessages: settings.commentMessages,
      fixedMessengerMessage: settings.fixedMessengerMessage,
    };
  }
  if (settings.responseMethod === "ai") {
    return { responseMethod: "ai", aiPrompt: settings.aiPrompt };
  }
  return { responseMethod: settings.responseMethod };
}

const EMPTY_SETTINGS = {
  responseMethod: "page",
  commentMessages: [""],
  fixedMessengerMessage: "",
  aiPrompt: "",
};

const PostSettings = () => {
  const { t } = useTranslation();
  const { postId } = useParams();
  const { service, companyId } = useCommentService();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [pageMethod, setPageMethod] = useState("manual");
  const [postText, setPostText] = useState("");
  const [postSettings, setPostSettings] = useState(EMPTY_SETTINGS);
  const [savedSettings, setSavedSettings] = useState(EMPTY_SETTINGS);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const load = async () => {
      try {
        const response = await service.getPostResponseMethod(postId);
        if (cancelled) return;
        if (response && response.success === false) {
          throw new Error(response.error || "");
        }
        const data = response?.data ?? null;
        const responseMethod = data
          ? SAVED_METHODS.includes(data.responseMethod)
            ? data.responseMethod
            : "manual"
          : "page";
        const loaded = {
          responseMethod,
          commentMessages: parseMessages(data?.commentMessages),
          fixedMessengerMessage: data?.fixedMessengerMessage || "",
          aiPrompt: data?.aiPrompt || "",
        };
        setPageMethod(response?.page?.responseMethod || "manual");
        setPostText(response?.post?.message || "");
        setPostSettings(loaded);
        setSavedSettings(loaded);
      } catch (error) {
        if (!cancelled) toast.error(error.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [postId, service]);

  const payload = useMemo(() => buildPayload(postSettings), [postSettings]);
  const dirty =
    postSettings.responseMethod !== savedSettings.responseMethod ||
    postSettings.fixedMessengerMessage !== savedSettings.fixedMessengerMessage ||
    postSettings.aiPrompt !== savedSettings.aiPrompt ||
    JSON.stringify(postSettings.commentMessages) !== JSON.stringify(savedSettings.commentMessages);
  const savedMethod = savedSettings.responseMethod === "page" ? pageMethod : savedSettings.responseMethod;
  const canApply = ["fixed", "ai"].includes(savedMethod) && !dirty && !saving && !answering;

  const pageMethodKey = ["fixed", "ai"].includes(pageMethod) ? pageMethod : "manual";

  const optionLabel = (key) =>
    key === "page"
      ? `${t("postSettings.page")} (${t(`postSettings.${pageMethodKey}`)})`
      : t(`postSettings.${key}`);

  const savePostSettings = async () => {
    setSaving(true);
    try {
      const response = await service.setPostResponseMethod(postId, payload);
      if (response && response.success === false) {
        throw new Error(response.error || "");
      }
      setSavedSettings(postSettings);
      toast.success(t("postSettings.saved"));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const applyResponseMethod = async () => {
    if (!canApply) return;
    setAnswering(true);
    try {
      const response = await service.applyPostResponseMethod(postId);
      if (response && response.success === false) {
        throw new Error(response.error || "");
      }
      const queued = Number(response?.data?.queued || 0);
      if (queued > 0) {
        toast.success(t("postSettings.answeringQueued", { count: queued }));
      } else {
        toast.warning(t("postSettings.noWaitingComments"));
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setAnswering(false);
    }
  };

  if (loading) {
    return (
      <div className="grid min-h-full place-items-center bg-background p-6">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-petrol" aria-hidden="true" />
          <span className="text-[12px]">{t("postSettings.loadingPostSettings")}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-background p-3 sm:p-5">
      <div className="mx-auto max-w-3xl overflow-hidden rounded-xl border border-border/70 bg-card">
        <header className="flex flex-wrap items-center gap-2 border-b border-border/70 px-3 py-2.5 sm:px-5">
          <button
            type="button"
            onClick={() => navigate("/posts")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
            {t("postSettings.backToPosts")}
          </button>
          <h1 className="text-sm font-semibold text-foreground">{t("postSettings.pageTitle")}</h1>
          {postText ? <p className="w-full truncate text-[12px] text-muted-foreground">{postText}</p> : null}
        </header>

        <section className="border-b border-border/70 px-3 py-4 sm:px-5">
          <h2 className="mb-3 text-[13px] font-semibold text-foreground">{t("postSettings.autoResponseMethodTitle")}</h2>
          <div role="radiogroup" aria-label={t("postSettings.autoResponseMethodTitle")} className="grid gap-2 sm:grid-cols-2">
            {METHODS.map(({ key, icon: Icon }) => {
              const selected = postSettings.responseMethod === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPostSettings((prev) => ({ ...prev, responseMethod: key }))}
                  className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-start text-[12px] font-medium transition-colors ${
                    selected ? "border-petrol bg-petrol-tint text-petrol" : "border-border/70 text-foreground hover:bg-muted"
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${selected ? "text-petrol" : "text-muted-foreground"}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">{optionLabel(key)}</span>
                  {selected ? <Check className="h-4 w-4 shrink-0 text-petrol" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>

          {postSettings.responseMethod === "fixed" ? (
            <div className="mt-4 space-y-3 border-t border-border/70 pt-4">
              <span className="block text-[12px] font-medium text-foreground">{t("postSettings.fixedCommentVariations")}</span>
              {postSettings.commentMessages.map((message, index) => (
                <div key={index} className="flex items-start gap-2">
                  <Textarea
                    value={message}
                    aria-label={t("postSettings.replyLabel", { index: index + 1 })}
                    placeholder={t("postSettings.replyPlaceholder")}
                    onChange={(event) => {
                      const next = [...postSettings.commentMessages];
                      next[index] = event.target.value;
                      setPostSettings((prev) => ({ ...prev, commentMessages: next }));
                    }}
                    className="min-h-[72px] flex-1 text-xs"
                  />
                  {postSettings.commentMessages.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPostSettings((prev) => ({
                          ...prev,
                          commentMessages: prev.commentMessages.filter((_, itemIndex) => itemIndex !== index),
                        }))
                      }
                      aria-label={t("postSettings.removeReply")}
                      title={t("postSettings.removeReply")}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/70 text-destructive transition-colors hover:bg-muted"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setPostSettings((prev) => ({ ...prev, commentMessages: [...prev.commentMessages, ""] }))}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("postSettings.addReply")}
              </button>
              <div className="space-y-1.5">
                <label htmlFor="post-fixed-messenger" className="block text-[12px] font-medium text-foreground">
                  {t("postSettings.fixedMessengerMessage")}
                </label>
                <Textarea
                  id="post-fixed-messenger"
                  value={postSettings.fixedMessengerMessage}
                  onChange={(event) => setPostSettings((prev) => ({ ...prev, fixedMessengerMessage: event.target.value }))}
                  placeholder={t("postSettings.fixedMessengerPlaceholder")}
                  className="min-h-[72px] text-xs"
                />
              </div>
            </div>
          ) : null}

          {postSettings.responseMethod === "ai" ? (
            <div className="mt-4 space-y-1.5 border-t border-border/70 pt-4">
              <label htmlFor="post-ai-prompt" className="block text-[12px] font-medium text-foreground">
                {t("postSettings.aiPromptLabel")}
              </label>
              <Textarea
                id="post-ai-prompt"
                value={postSettings.aiPrompt}
                onChange={(event) => setPostSettings((prev) => ({ ...prev, aiPrompt: event.target.value }))}
                placeholder={t("postSettings.aiPromptPlaceholder")}
                className="min-h-[96px] text-xs"
              />
            </div>
          ) : null}
        </section>

        <footer className="flex flex-wrap gap-2 px-3 py-3 sm:px-5">
          <Button
            type="button"
            size="md"
            onClick={savePostSettings}
            disabled={saving}
            className="min-h-9 bg-petrol text-on-petrol hover:bg-petrol-hover"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {saving ? t("postSettings.saving") : t("postSettings.saveSettings")}
          </Button>
          <Button
            type="button"
            size="md"
            variant="outline"
            onClick={applyResponseMethod}
            disabled={!canApply}
            className="min-h-9"
          >
            {answering ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Repeat2 className="h-4 w-4" aria-hidden="true" />
            )}
            {t("postSettings.applyResponse")}
          </Button>
          <Button
            type="button"
            size="md"
            variant="outline"
            onClick={() => navigate(inCompany(`/posts/${postId}/comments`, companyId))}
            className="min-h-9"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            {t("postSettings.viewPostComments")}
          </Button>
        </footer>
      </div>
    </div>
  );
};

export default PostSettings;
