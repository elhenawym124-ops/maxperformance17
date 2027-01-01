const INBOX_PAGES =
  /^\/(facebook-inbox|instagram-inbox|tiktok-inbox|unified-inbox|conversations|conversations-improved|whatsapp|whatsapp\/chat|whatsapp-chat\/.+)\/?$/;

/** The full-height message pages, not the settings and reports that share their address. */
export const isInboxWorkspaceRoute = (pathname: string): boolean => INBOX_PAGES.test(pathname);

export const onWindowResize = (notify: () => void) => {
  window.addEventListener('resize', notify);
  return () => window.removeEventListener('resize', notify);
};
