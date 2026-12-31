/**
 * Teach / Record Macro Engine for the in-app Embedded Browser (`WebContentsView`).
 *
 * Captures the operator's real clicks, typing, dropdown selections, Enter/Escape keys,
 * and navigations inside the isolated browser tab so they can be handed directly to
 * an AI agent as a reusable `desktop_browser_act(action="batch")` workflow or scheduled job.
 *
 * Privacy & Security Invariants:
 * - Zero preload script required; attaches temporary listeners and removes them on stop.
 * - Sensitive fields (password, OTP, CVV, card, secret, token, كلمة المرور, رمز التحقق)
 *   are redacted INSIDE the page listener before leaving the DOM — secrets never touch IPC or LLM prompts.
 * - Bounded to 30 steps with consecutive same-field `type` coalescing.
 */
import type { WebContents } from 'electron';
import { randomBytes } from 'crypto';
import type { BrowserRecordingState, RecordedBrowserStep } from '../shared/contract';

const REC_PREFIX = '__MAXP_REC__:';
const MAX_RECORDED_STEPS = 30;

const SENSITIVE_LABEL_RE =
  /(pass(word)?|pwd|otp|one[-_]?time|cvv|cvc|card[-_]?num|cc[-_]|credit|debit|pin|secret|token|ssn|iban|routing|كلمة\s*(?:المرور|السر)|رمز\s*التحقق|الرقم\s*السري)/i;

interface ActiveRecorderSession {
  scope: string;
  profileId: string;
  wc: WebContents;
  recording: boolean;
  steps: RecordedBrowserStep[];
  onChange: (state: BrowserRecordingState) => void;
  onConsole: (_event: unknown, _level: number, message: string) => void;
  onNavigate: (_event: unknown, url: string) => void;
  onFinishLoad: () => void;
}

const sessionsByScope = new Map<string, ActiveRecorderSession>();

const PAGE_RECORDER_SCRIPT = `(() => {
  if (typeof window.__maxpRecCleanup === 'function') window.__maxpRecCleanup();
  const SENS = ${SENSITIVE_LABEL_RE.toString()};
  const emit = (payload) => {
    try { console.debug('${REC_PREFIX}' + JSON.stringify(payload)); } catch {}
  };
  const isSensitive = (el) => {
    if (!el) return false;
    if (String(el.type || '').toLowerCase() === 'password') return true;
    const fp = [el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute && el.getAttribute('aria-label'), el.getAttribute && el.getAttribute('data-testid')]
      .filter(Boolean).join(' ');
    return SENS.test(fp);
  };
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\\\]/g, '\\\\$&'));
  const buildSelector = (el) => {
    if (!el || !el.tagName) return '';
    if (el.id) return '#' + cssEsc(el.id);
    const tid = el.getAttribute && el.getAttribute('data-testid');
    if (tid) return '[data-testid="' + String(tid).replace(/"/g, '\\\\"') + '"]';
    const aria = el.getAttribute && el.getAttribute('aria-label');
    if (aria && aria.length <= 60) return el.tagName.toLowerCase() + '[aria-label="' + aria.replace(/"/g, '\\\\"') + '"]';
    const name = el.getAttribute && el.getAttribute('name');
    if (name && name.length <= 50) return el.tagName.toLowerCase() + '[name="' + name.replace(/"/g, '\\\\"') + '"]';
    return el.tagName.toLowerCase();
  };
  const labelOf = (el) => {
    const raw = (el.getAttribute && el.getAttribute('aria-label')) || el.innerText || el.placeholder || el.name || el.title || '';
    return String(raw).replace(/\\s+/g, ' ').trim().slice(0, 72);
  };
  const onClick = (e) => {
    const raw = e.target && e.target.closest
      ? e.target.closest('a,button,[role="button"],[role="tab"],[role="menuitem"],[role="link"],input[type="submit"],input[type="checkbox"],input[type="radio"]')
      : null;
    if (!raw) return;
    emit({ action: 'click', selector: buildSelector(raw), label: labelOf(raw) });
  };
  const onChange = (e) => {
    const el = e.target;
    if (!el || !el.tagName) return;
    const tag = el.tagName.toUpperCase();
    const selector = buildSelector(el);
    const label = labelOf(el);
    if (tag === 'SELECT') {
      emit({ action: 'select', selector, label, value: String(el.value || '').slice(0, 120) });
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      const t = String(el.type || '').toLowerCase();
      if (t === 'checkbox' || t === 'radio' || t === 'file' || t === 'submit' || t === 'button') return;
      if (isSensitive(el)) {
        emit({ action: 'type', selector, label: label || 'حقل حساس', redacted: true });
      } else {
        emit({ action: 'type', selector, label, text: String(el.value || '').slice(0, 200) });
      }
    }
  };
  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      emit({ action: 'press', key: e.key });
    }
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('change', onChange, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.__maxpRecCleanup = () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('change', onChange, true);
    document.removeEventListener('keydown', onKeyDown, true);
    delete window.__maxpRecCleanup;
  };
})();`;

/** Pure parser for recorded DOM events emitted over `console-message`, enforcing sensitive redaction. */
export function parseRecordedConsoleMessage(message: string): Omit<RecordedBrowserStep, 'id' | 'at'> | null {
  if (!message || !message.startsWith(REC_PREFIX)) return null;
  try {
    const raw = JSON.parse(message.slice(REC_PREFIX.length)) as Record<string, unknown>;
    const action = String(raw.action || '');
    if (!['click', 'type', 'select', 'press', 'goto'].includes(action)) return null;
    const selector = raw.selector ? String(raw.selector).slice(0, 160) : undefined;
    const label = raw.label ? String(raw.label).slice(0, 80) : undefined;
    const redacted =
      Boolean(raw.redacted) ||
      (action === 'type' && Boolean(SENSITIVE_LABEL_RE.test(`${label || ''} ${selector || ''}`)));

    if (action === 'type') {
      return {
        action: 'type',
        selector,
        label,
        text: redacted ? '[REDACTED]' : String(raw.text ?? '').slice(0, 200),
        redacted: redacted || undefined,
      };
    }
    if (action === 'select') {
      return { action: 'select', selector, label, value: String(raw.value ?? '').slice(0, 120) };
    }
    if (action === 'press') {
      return { action: 'press', key: String(raw.key || 'Enter').slice(0, 24) };
    }
    if (action === 'goto') {
      return { action: 'goto', url: String(raw.url || '').slice(0, 400) };
    }
    return { action: 'click', selector, label };
  } catch {
    return null;
  }
}

/** Converts recorded user steps into a clean `desktop_browser_act(action="batch")` JSON payload with zero secrets. */
export function buildRecordedBatchSteps(steps: RecordedBrowserStep[]): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const s of steps.slice(0, 16)) {
    if (s.action === 'goto' && s.url) {
      out.push({ action: 'goto', url: s.url });
      out.push({ action: 'wait_network_idle', idle_ms: 500 });
    } else if (s.action === 'click') {
      out.push({
        action: 'click',
        ...(s.selector ? { selector: s.selector } : {}),
        ...(s.label ? { text: s.label } : {}),
      });
    } else if (s.action === 'type') {
      if (s.redacted) {
        out.push({ action: 'otp_prompt', ...(s.selector ? { selector: s.selector } : {}), label: s.label || 'رمز التحقق' });
      } else {
        out.push({ action: 'type', ...(s.selector ? { selector: s.selector } : {}), text: s.text || '' });
      }
    } else if (s.action === 'select') {
      out.push({ action: 'select', ...(s.selector ? { selector: s.selector } : {}), value: s.value || '' });
    } else if (s.action === 'press' && s.key) {
      out.push({ action: 'press', key: s.key });
    }
    if (out.length >= 16) break;
  }
  return out.slice(0, 16);
}

function toPublicState(sess: ActiveRecorderSession | undefined, profileId: string): BrowserRecordingState {
  if (!sess || sess.profileId !== profileId) {
    return { recording: false, profileId, steps: [] };
  }
  return {
    recording: sess.recording,
    profileId: sess.profileId,
    steps: [...sess.steps],
  };
}

function pushStep(sess: ActiveRecorderSession, step: Omit<RecordedBrowserStep, 'id' | 'at'>): void {
  if (!sess.recording) return;
  const last = sess.steps[sess.steps.length - 1];
  // Coalesce consecutive edits on the same input field
  if (step.action === 'type' && last && last.action === 'type' && step.selector && last.selector === step.selector) {
    last.text = step.text;
    last.redacted = step.redacted;
    last.at = new Date().toISOString();
    sess.onChange(toPublicState(sess, sess.profileId));
    return;
  }
  // Avoid duplicate consecutive goto to identical URL
  if (step.action === 'goto' && last && last.action === 'goto' && last.url === step.url) {
    return;
  }
  if (sess.steps.length >= MAX_RECORDED_STEPS) return;
  sess.steps.push({
    id: `step_${randomBytes(3).toString('hex')}`,
    ...step,
    at: new Date().toISOString(),
  });
  sess.onChange(toPublicState(sess, sess.profileId));
}

function detachListeners(sess: ActiveRecorderSession): void {
  if (!sess.wc.isDestroyed()) {
    sess.wc.removeListener('console-message', sess.onConsole);
    sess.wc.removeListener('did-navigate', sess.onNavigate);
    sess.wc.removeListener('did-finish-load', sess.onFinishLoad);
    void sess.wc.executeJavaScript('typeof window.__maxpRecCleanup === "function" && window.__maxpRecCleanup();', true).catch(() => {});
  }
}

export function startBrowserRecording(
  scope: string,
  profileId: string,
  wc: WebContents,
  onChange: (state: BrowserRecordingState) => void,
): BrowserRecordingState {
  const prev = sessionsByScope.get(scope);
  if (prev) detachListeners(prev);

  const sess: ActiveRecorderSession = {
    scope,
    profileId,
    wc,
    recording: true,
    steps: [],
    onChange,
    onConsole: (_event, _level, message) => {
      const parsed = parseRecordedConsoleMessage(message);
      if (parsed) pushStep(sess, parsed);
    },
    onNavigate: (_event, url) => {
      if (url && /^https?:\/\//i.test(url)) {
        pushStep(sess, { action: 'goto', url });
      }
    },
    onFinishLoad: () => {
      if (sess.recording && !sess.wc.isDestroyed()) {
        void sess.wc.executeJavaScript(PAGE_RECORDER_SCRIPT, true).catch(() => {});
      }
    },
  };

  sessionsByScope.set(scope, sess);
  const startUrl = !wc.isDestroyed() ? wc.getURL() : '';
  if (startUrl && /^https?:\/\//i.test(startUrl)) {
    sess.steps.push({
      id: `step_${randomBytes(3).toString('hex')}`,
      action: 'goto',
      url: startUrl,
      at: new Date().toISOString(),
    });
  }

  if (!wc.isDestroyed()) {
    wc.on('console-message', sess.onConsole);
    wc.on('did-navigate', sess.onNavigate);
    wc.on('did-finish-load', sess.onFinishLoad);
    void wc.executeJavaScript(PAGE_RECORDER_SCRIPT, true).catch(() => {});
  }

  const st = toPublicState(sess, profileId);
  onChange(st);
  return st;
}

export function stopBrowserRecording(scope: string, profileId: string): BrowserRecordingState {
  const sess = sessionsByScope.get(scope);
  if (!sess) return { recording: false, profileId, steps: [] };
  sess.recording = false;
  detachListeners(sess);
  const st = toPublicState(sess, profileId);
  sess.onChange(st);
  return st;
}

export function clearBrowserRecording(scope: string, profileId: string): BrowserRecordingState {
  const sess = sessionsByScope.get(scope);
  if (sess) {
    sess.recording = false;
    sess.steps = [];
    detachListeners(sess);
    sessionsByScope.delete(scope);
    const st = { recording: false, profileId, steps: [] };
    sess.onChange(st);
    return st;
  }
  return { recording: false, profileId, steps: [] };
}

export function getBrowserRecordingState(scope: string, profileId: string): BrowserRecordingState {
  return toPublicState(sessionsByScope.get(scope), profileId);
}
