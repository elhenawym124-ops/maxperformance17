const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

export type SignupAction = "free" | "paid";

export function buildSignupHref(opts: {
  source?: string;
  theme?: string;
  redirect?: string;
  action?: SignupAction;
}): string {
  const params = new URLSearchParams();
  if (opts.source) params.set("source", opts.source);
  if (opts.theme) params.set("theme", opts.theme);
  if (opts.redirect) params.set("redirect", opts.redirect);
  if (opts.action) params.set("action", opts.action);
  if (typeof window !== "undefined") {
    const incoming = new URLSearchParams(window.location.search);
    for (const k of UTM_KEYS) {
      const v = incoming.get(k);
      if (v) params.set(k, v);
    }
  }
  const qs = params.toString();
  return "/auth/register" + (qs ? `?${qs}` : "");
}
