# Retire Duplicate `/admin/agent-chat` Page (2026-12-14)

## Summary
`/admin/agent-profiles` already includes both the embedded `AgentChatTab` (`?tab=chat`) and the live side-by-side split-pane chat (`محادثة جانبية`) backed by `UnifiedAgentChat`, making the standalone `/admin/agent-chat` (`AgentChatStudioPage.tsx`) page redundant.

## Changes
- Removed `/admin/agent-chat` ("محادثات الإيجنت") from `apps/frontend/src/config/sidebar.ts`.
- Replaced `/admin/agent-chat` in `apps/frontend/src/App.tsx` with `AgentChatLegacyRedirect`, preserving query parameters (e.g., `?agent=<id>`) and redirecting to `/admin/agent-profiles?tab=chat`.
- Updated direct navigations (`AgentToolsPage`, `SkillInspectorDrawer`, `PartnerAgentsTab`, `Register`, `AiInboxLanding`, `MessagingLanding`) to target `/admin/agent-profiles?tab=chat` directly, removed the redundant header menu entry in `AgentProfileHeader`, and removed the dead `AgentChatStudioPage.tsx` file and `Layout.tsx` pathname entry.
