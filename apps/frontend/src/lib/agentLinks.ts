/**
 * A link written as plain text in an agent's reply. Sentence punctuation after it stays
 * outside. Agents sometimes drop `https://` from our own addresses, so those count too.
 * One non-capturing pattern, so it can sit inside a larger one.
 */
export const BARE_LINK = String.raw`(?:https?:\/\/|www\.|(?:[A-Za-z0-9-]+\.)*maxp\.online\/)[^\s<>"'\x60|*«»]*[^\s<>"'\x60|*«».,،؛:;!?؟()[\]]`;

const WHOLE_LINK = new RegExp(`^${BARE_LINK}$`);

/** The address to open when `text` is nothing but a link, otherwise null. */
export const bareLinkHref = (text: string): string | null => {
  if (!WHOLE_LINK.test(text)) return null;
  return /^https?:/.test(text) ? text : `https://${text}`;
};
