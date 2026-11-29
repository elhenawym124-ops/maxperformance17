import type { PostStatus, TargetStatus } from "../../services/socialPublishingService";
import { POST_STATUS_META, TARGET_STATUS_META } from "./publishingUtils";

export function PostStatusPill({ status }: { status: PostStatus }) {
  const meta = POST_STATUS_META[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.pill}`}
    >
      {meta.label}
    </span>
  );
}

export function TargetStatusPill({ status }: { status: TargetStatus }) {
  const meta = TARGET_STATUS_META[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.pill}`}
    >
      {meta.label}
    </span>
  );
}
