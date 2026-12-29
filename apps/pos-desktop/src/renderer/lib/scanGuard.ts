import { physicalKey } from './catalog';

/**
 * A scanner types like a keyboard, much faster than a hand, into whatever has the focus, and ends with
 * Enter. With the payment dialog open that is a barcode as the cash received, and the sale confirmed.
 *
 * Fields that expect a code say so: `data-scan="own"` gets a `scan` event with what was scanned and nothing
 * typed before it, then the whole text in case the scanner paused half way, `data-scan="fill"` gets the code in Latin letters, whatever the keyboard language.
 */
export const SCAN = 'scan';
const GAP_MS = 50;
const SHORTEST = 6;
/** Shorter codes can be an amount typed by hand, so only a speed no hand reaches counts. */
const SHORT_GAP_MS = 30;
const SHORTEST_FAST = 3;

type TextField = HTMLInputElement | HTMLTextAreaElement;
const isField = (target: EventTarget | null): target is TextField =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/** The way React hears about it. */
function setValue(field: TextField, value: string): void {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Returns the function that stops it. */
export function guardScans(onStray: () => void): () => void {
  let typed = '';
  let last = -Infinity;
  let before = '';
  let slowest = 0;

  const onKey = (event: KeyboardEvent) => {
    const gap = event.timeStamp - last;
    const fast = gap < GAP_MS && !event.repeat;
    last = event.timeStamp;
    const field = isField(event.target) ? event.target : null;

    if (event.key !== 'Enter' && event.key !== 'Tab') {
      if (!fast) {
        typed = '';
        slowest = 0;
        before = field?.value ?? '';
      } else slowest = Math.max(slowest, gap);
      typed += physicalKey(event);
      return;
    }

    const code = fast ? typed : '';
    typed = '';
    if (code.length < (Math.max(slowest, gap) < SHORT_GAP_MS ? SHORTEST_FAST : SHORTEST)) return;
    const mode = field?.dataset.scan;
    if (mode === 'fill') setValue(field as TextField, code);
    if (mode === 'fill' && event.key === 'Enter') return;

    event.preventDefault();
    event.stopPropagation();
    if (mode === 'own') {
      const text = (field as TextField).value;
      const shown = text.startsWith(before) ? text.slice(before.length) : text;
      field?.dispatchEvent(new CustomEvent<string[]>(SCAN, { detail: [shown, code, text] }));
    } else if (mode === 'fill') field?.form?.requestSubmit();
    else {
      if (field) setValue(field, before);
      onStray();
    }
  };

  window.addEventListener('keydown', onKey, true);
  return () => window.removeEventListener('keydown', onKey, true);
}
