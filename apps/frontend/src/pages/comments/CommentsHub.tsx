import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Facebook, Instagram } from "lucide-react";
import InstagramComments from "../instagram-studio/InstagramComments";
import PostsManagement from "./PostsManagement";

/**
 * One entry for comment management, with a visible channel switch.
 * `?platform=instagram` renders the Instagram manager; the default stays the
 * Facebook posts/comments workspace.
 */
export default function CommentsHub() {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const isInstagram = (params.get("platform") || "").toLowerCase() === "instagram";

  const tabs = [
    {
      key: "facebook",
      to: "/unified-comments",
      label: t("sidebar.facebookSection"),
      icon: Facebook,
      active: !isInstagram,
    },
    {
      key: "instagram",
      to: "/unified-comments?platform=instagram",
      label: t("sidebar.instagramSection"),
      icon: Instagram,
      active: isInstagram,
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <nav
        aria-label={t("sidebar.unifiedComments")}
        className="flex shrink-0 items-center gap-1 overflow-x-auto scrollbar-none"
      >
        {tabs.map(({ key, to, label, icon: Icon, active }) => (
          <Link
            key={key}
            to={to}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-medium transition-colors ${
              active
                ? "border-petrol bg-petrol/10 text-petrol"
                : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>

      {isInstagram ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <InstagramComments />
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <PostsManagement />
        </div>
      )}
    </div>
  );
}
