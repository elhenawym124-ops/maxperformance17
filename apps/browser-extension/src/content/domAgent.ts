/**
 * MaxP Self-Contained DOM Agent (IIFE Content Script)
 *
 * Security invariants enforced directly inside the page:
 * 1. Hidden-DOM & Prompt-Injection Stripper: ignores display:none, visibility:hidden,
 *    opacity:0, font-size:0, aria-hidden="true", zero-size elements, <script>/<style>.
 * 2. Sensitive Field Redactor: NEVER returns values from password, OTP, CVV, credit card,
 *    secret/token inputs, document.cookie, localStorage, or sessionStorage.
 * 3. Active Agent HUD Banner with instant Kill Switch (Abort) inside a Shadow DOM root.
 */

interface DomCommand {
  commandId: string;
  actionType: string;
  params?: Record<string, any>;
}

const SENSITIVE_FIELD_REGEX =
  /(pass(word)?|pwd|otp|one[-_]?time|cvv|cvc|card[-_]?num|cc[-_]|credit|debit|pin|secret|token|ssn|iban|routing)/i;

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'HEAD',
  'META',
  'LINK',
]);

const BANNER_HOST_ID = '__maxp_agent_hud_host__';

let abortedCommands = new Set<string>();
let globalAborted = false;

function isSensitiveInput(el: Element): boolean {
  const tag = el.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
  const input = el as HTMLInputElement;
  if (input.type && input.type.toLowerCase() === 'password') return true;
  const fingerprint = [
    input.name,
    input.id,
    input.autocomplete,
    input.placeholder,
    input.getAttribute('aria-label'),
    input.getAttribute('data-testid'),
  ]
    .filter(Boolean)
    .join(' ');
  return SENSITIVE_FIELD_REGEX.test(fingerprint);
}

function isElementVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.id === BANNER_HOST_ID || el.closest(`#${BANNER_HOST_ID}`)) return false;
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.visibility === 'collapse' ||
    parseFloat(style.opacity || '1') <= 0.01 ||
    parseFloat(style.fontSize || '12') <= 0.5
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0.5 && rect.height <= 0.5) return false;
  return true;
}

function isHiddenAncestor(node: Node): boolean {
  let cur: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  while (cur && cur instanceof HTMLElement) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.id === BANNER_HOST_ID) return true;
    if (cur.hidden || cur.getAttribute('aria-hidden') === 'true') return true;
    const style = window.getComputedStyle(cur);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      parseFloat(style.opacity || '1') <= 0.01 ||
      parseFloat(style.fontSize || '12') <= 0.5
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function buildStableSelector(el: Element): string {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const testId = el.getAttribute('data-testid');
  if (testId) return `[data-testid="${testId.replace(/"/g, '\\"')}"]`;
  const name = el.getAttribute('name');
  if (name) return `${el.tagName.toLowerCase()}[name="${name.replace(/"/g, '\\"')}"]`;
  const aria = el.getAttribute('aria-label');
  if (aria) return `${el.tagName.toLowerCase()}[aria-label="${aria.replace(/"/g, '\\"')}"]`;

  const parts: string[] = [];
  let cur: Element | null = el;
  let depth = 0;
  while (cur && cur !== document.body && depth < 4) {
    let seg = cur.tagName.toLowerCase();
    const parent: Element | null = cur.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter((c: Element) => c.tagName === cur!.tagName);
      if (siblings.length > 1) {
        seg += `:nth-of-type(${siblings.indexOf(cur) + 1})`;
      }
    }
    parts.unshift(seg);
    cur = parent;
    depth += 1;
  }
  return parts.join(' > ');
}

function showActiveBanner(actionType: string, commandId: string) {
  let host = document.getElementById(BANNER_HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = BANNER_HOST_ID;
    host.style.cssText =
      'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:auto;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .bar {
          display:flex;align-items:center;gap:10px;padding:7px 14px;
          background:#09090b;color:#f4f4f5;border:1px solid rgba(99,102,241,0.55);
          border-radius:999px;font-family:system-ui,sans-serif;font-size:12px;
          box-shadow:0 8px 28px rgba(0,0,0,0.45);direction:rtl;
        }
        .dot { width:8px;height:8px;border-radius:50%;background:#10b981; }
        .btn {
          background:#e11d48;color:#fff;border:none;border-radius:999px;
          padding:3px 10px;font-size:11px;font-weight:700;cursor:pointer;
        }
        .btn:hover { background:#be123c; }
      </style>
      <div class="bar">
        <span class="dot"></span>
        <span id="label">MaxP Agent يعمل على هذه الصفحة</span>
        <button id="abortBtn" class="btn" type="button">إيقاف فوري</button>
      </div>
    `;
    shadow.getElementById('abortBtn')?.addEventListener('click', () => {
      globalAborted = true;
      abortedCommands.add(commandId);
      try {
        chrome.runtime.sendMessage({ type: 'BRIDGE_SET_KILL_SWITCH', enabled: true });
      } catch {
        // ignore
      }
      hideActiveBanner();
    });
    document.documentElement.appendChild(host);
  }
  const labelEl = host.shadowRoot?.getElementById('label');
  if (labelEl) {
    labelEl.textContent = `MaxP Agent ينفّذ: ${actionType}`;
  }
}

function hideActiveBanner() {
  const host = document.getElementById(BANNER_HOST_ID);
  if (host) host.remove();
}

function readSemanticPageSnapshot(maxChars = 12000) {
  let strippedHiddenCount = 0;
  let redactedFieldCount = 0;

  // Count hidden elements explicitly to prove prompt-injection stripping
  document.querySelectorAll('body *').forEach((el) => {
    if (SKIP_TAGS.has(el.tagName) || el.id === BANNER_HOST_ID) return;
    if (!isElementVisible(el) && (el.textContent || '').trim().length > 0) {
      strippedHiddenCount += 1;
    }
  });

  // Walk visible text nodes only
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const chunks: string[] = [];
  let totalLen = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const raw = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!raw) continue;
    if (isHiddenAncestor(node)) continue;
    if (totalLen + raw.length > maxChars) {
      chunks.push(raw.slice(0, Math.max(0, maxChars - totalLen)));
      break;
    }
    chunks.push(raw);
    totalLen += raw.length + 1;
  }

  // Interactive elements snapshot with strict redaction
  const interactiveElements: Array<Record<string, any>> = [];
  const candidates = document.querySelectorAll('a, button, input, select, textarea, [role="button"]');
  let refIndex = 1;
  for (const el of Array.from(candidates)) {
    if (interactiveElements.length >= 60) break;
    if (!isElementVisible(el)) continue;

    const sensitive = isSensitiveInput(el);
    if (sensitive) redactedFieldCount += 1;

    const inputEl = el as HTMLInputElement;
    const rawVal =
      el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
        ? sensitive
          ? '[REDACTED]'
          : String(inputEl.value || '').slice(0, 120)
        : undefined;

    interactiveElements.push({
      ref: `ref_${refIndex++}`,
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type') || undefined,
      selector: buildStableSelector(el),
      text: (el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100),
      value: rawVal,
      redacted: sensitive || undefined,
      href: el.tagName === 'A' ? (el as HTMLAnchorElement).href : undefined,
    });
  }

  return {
    title: document.title,
    url: window.location.href,
    text: chunks.join('\n'),
    interactiveElements,
    redactedFieldCount,
    strippedHiddenCount,
    untrustedEnvelope: true,
  };
}

function extractVisibleTables(maxRows = 100) {
  const tables: Array<{ index: number; headers: string[]; rows: string[][] }> = [];
  const tableEls = Array.from(document.querySelectorAll('table'));

  tableEls.forEach((table, idx) => {
    if (!isElementVisible(table)) return;
    const headers: string[] = [];
    table.querySelectorAll('thead th, thead td').forEach((cell) => {
      if (isElementVisible(cell)) {
        headers.push((cell.textContent || '').replace(/\s+/g, ' ').trim());
      }
    });

    const rows: string[][] = [];
    const bodyRows = table.querySelectorAll('tbody tr');
    const rowNodes = bodyRows.length > 0 ? bodyRows : table.querySelectorAll('tr');
    for (const tr of Array.from(rowNodes)) {
      if (rows.length >= maxRows) break;
      if (!isElementVisible(tr)) continue;
      const cells = Array.from(tr.querySelectorAll('td, th'))
        .filter((c) => isElementVisible(c))
        .map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim());
      if (cells.length > 0) {
        if (headers.length === 0 && tr.querySelector('th')) {
          headers.push(...cells);
        } else {
          rows.push(cells);
        }
      }
    }
    tables.push({ index: idx, headers, rows });
  });

  return {
    title: document.title,
    url: window.location.href,
    tables,
    tableCount: tables.length,
    untrustedEnvelope: true,
  };
}

function setInputValueSafely(el: HTMLElement, value: string) {
  if (isSensitiveInput(el)) {
    throw new Error('SENSITIVE_FIELD_BLOCKED: Refusing to automate password/OTP/card inputs');
  }
  const proto =
    el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : el.tagName === 'SELECT'
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(el, value);
  } else {
    (el as HTMLInputElement).value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

async function waitForSelector(selector: string, timeoutMs = 8000): Promise<Element> {
  const deadline = Date.now() + Math.min(Math.max(timeoutMs, 500), 15000);
  while (Date.now() < deadline) {
    const el = document.querySelector(selector);
    if (el && isElementVisible(el)) return el;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Selector not found or not visible within timeout: ${selector}`);
}

async function executeDomCommand(cmd: DomCommand): Promise<Record<string, any>> {
  const { commandId, actionType, params = {} } = cmd;
  globalAborted = false;

  if (abortedCommands.has(commandId)) {
    return { ok: false, errorCode: 'ABORTED_BY_USER', error: 'Command aborted by user' };
  }

  showActiveBanner(actionType, commandId);

  try {
    if (globalAborted || abortedCommands.has(commandId)) {
      return { ok: false, errorCode: 'ABORTED_BY_USER', error: 'Command aborted by user' };
    }

    switch (actionType) {
      case 'read_page': {
        const maxChars = Math.min(Math.max(Number(params.maxChars) || 12000, 1000), 25000);
        const snapshot = readSemanticPageSnapshot(maxChars);
        return {
          ok: true,
          targetUrl: window.location.href,
          data: snapshot,
          summary: {
            textLength: snapshot.text.length,
            interactiveCount: snapshot.interactiveElements.length,
            redactedFieldCount: snapshot.redactedFieldCount,
            strippedHiddenCount: snapshot.strippedHiddenCount,
          },
        };
      }

      case 'extract_table': {
        const result = extractVisibleTables(Number(params.maxRows) || 100);
        return {
          ok: true,
          targetUrl: window.location.href,
          data: result,
          summary: { tableCount: result.tableCount },
        };
      }

      case 'scroll_page': {
        const amount = Number(params.deltaY ?? 600);
        window.scrollBy({ top: amount, behavior: 'smooth' });
        return {
          ok: true,
          targetUrl: window.location.href,
          data: { scrollY: window.scrollY, innerHeight: window.innerHeight },
        };
      }

      case 'wait_for_selector': {
        if (!params.selector) throw new Error('selector is required');
        await waitForSelector(String(params.selector), Number(params.timeoutMs) || 8000);
        return { ok: true, targetUrl: window.location.href, data: { found: true, selector: params.selector } };
      }

      case 'fill_input': {
        const el = await waitForSelector(String(params.selector || ''), 5000);
        setInputValueSafely(el as HTMLElement, String(params.value ?? ''));
        return {
          ok: true,
          targetUrl: window.location.href,
          data: { filled: true, selector: params.selector },
        };
      }

      case 'select_option': {
        const el = await waitForSelector(String(params.selector || ''), 5000);
        setInputValueSafely(el as HTMLElement, String(params.value ?? ''));
        return {
          ok: true,
          targetUrl: window.location.href,
          data: { selected: true, selector: params.selector, value: params.value },
        };
      }

      case 'click_element': {
        const el = (await waitForSelector(String(params.selector || ''), 5000)) as HTMLElement;
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        el.click();
        return {
          ok: true,
          targetUrl: window.location.href,
          data: { clicked: true, selector: params.selector },
        };
      }

      case 'fill_and_click': {
        const fields: Array<{ selector: string; value: string }> = Array.isArray(params.fields)
          ? params.fields
          : params.inputSelector
            ? [{ selector: String(params.inputSelector), value: String(params.value ?? '') }]
            : [];
        for (const f of fields) {
          if (globalAborted || abortedCommands.has(commandId)) {
            return { ok: false, errorCode: 'ABORTED_BY_USER', error: 'Command aborted by user' };
          }
          const inputEl = (await waitForSelector(f.selector, 5000)) as HTMLElement;
          setInputValueSafely(inputEl, f.value);
        }
        if (params.clickSelector || params.selector) {
          const clickTarget = String(params.clickSelector || params.selector);
          const btn = (await waitForSelector(clickTarget, 5000)) as HTMLElement;
          btn.scrollIntoView({ block: 'center', behavior: 'instant' });
          btn.click();
        }
        return {
          ok: true,
          targetUrl: window.location.href,
          data: { filledCount: fields.length, clicked: Boolean(params.clickSelector || params.selector) },
        };
      }

      case 'submit_form': {
        const form = document.querySelector(String(params.selector || 'form')) as HTMLFormElement | null;
        if (!form) throw new Error(`Form not found: ${params.selector || 'form'}`);
        if (typeof form.requestSubmit === 'function') {
          form.requestSubmit();
        } else {
          form.submit();
        }
        return { ok: true, targetUrl: window.location.href, data: { submitted: true } };
      }

      default:
        return { ok: false, errorCode: 'UNSUPPORTED_DOM_ACTION', error: `Unknown DOM action: ${actionType}` };
    }
  } catch (err: any) {
    const msg = String(err?.message || 'DOM command failed');
    const isSensitive = msg.startsWith('SENSITIVE_FIELD_BLOCKED');
    return {
      ok: false,
      targetUrl: window.location.href,
      errorCode: isSensitive ? 'SENSITIVE_FIELD_BLOCKED' : 'DOM_ACTION_FAILED',
      error: msg,
    };
  } finally {
    setTimeout(() => hideActiveBanner(), 1200);
  }
}

// Register singleton listener once per tab
const w = window as any;
if (!w.__MAXP_DOM_AGENT_INSTALLED__) {
  w.__MAXP_DOM_AGENT_INSTALLED__ = true;
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'MAXP_DOM_ABORT') {
      globalAborted = true;
      if (message.commandId) abortedCommands.add(message.commandId);
      hideActiveBanner();
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === 'MAXP_DOM_CMD') {
      executeDomCommand(message.payload)
        .then((res) => sendResponse(res))
        .catch((err) =>
          sendResponse({
            ok: false,
            errorCode: 'DOM_UNHANDLED_ERROR',
            error: String(err?.message || err),
          })
        );
      return true; // keep channel open for async response
    }
    return false;
  });
}
