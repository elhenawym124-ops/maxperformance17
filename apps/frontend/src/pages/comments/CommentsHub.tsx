import { useSearchParams } from "react-router-dom";
import InstagramComments from "../instagram-studio/InstagramComments";
import PostsManagement from "./PostsManagement";

/**
 * One entry for comment management.
 * `?platform=instagram` renders the Instagram inbox-style comment manager;
 * the default stays the existing Facebook posts/comments workspace.
 */
export default function CommentsHub() {
  const [params] = useSearchParams();
  const platform = (params.get("platform") || "").toLowerCase();
  if (platform === "instagram") {
    return <InstagramComments />;
  }
  return <PostsManagement />;
}
