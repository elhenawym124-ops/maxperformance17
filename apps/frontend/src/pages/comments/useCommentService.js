import { useSearchParams } from "react-router-dom";
import CommentService from "../../services/commentService";

/** A link to a post's page that keeps working in the post's company, whichever one is open. */
export const inCompany = (path, companyId) => (companyId ? `${path}?co=${encodeURIComponent(companyId)}` : path);

/** The comments service for the company named in the address (`co`). */
export const useCommentService = () => {
  const companyId = useSearchParams()[0].get("co");
  return { service: CommentService.in(companyId), companyId };
};
