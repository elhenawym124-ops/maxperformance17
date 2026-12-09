const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

export type SignupAction = "free" | "paid";

export function buildSignupHref(
  opts: {
    source?: string;
    theme?: string;
    redirect?: string;
    action?: SignupAction;
  },
  search?: string,
): string {
  const params = new URLSearchParams();
  if (opts.source) params.set("source", opts.source);
  if (opts.theme) params.set("theme", opts.theme);
  if (opts.redirect) params.set("redirect", opts.redirect);
  if (opts.action) params.set("action", opts.action);
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  if (rawSearch) {
    const incoming = new URLSearchParams(rawSearch);
    for (const k of UTM_KEYS) {
      const v = incoming
        .getAll(k)
        .map((item) => item.trim())
        .find((item) => item.length > 0);
      if (v) params.set(k, v);
    }
  }
  const qs = params.toString();
  return "/auth/register" + (qs ? `?${qs}` : "");
}
