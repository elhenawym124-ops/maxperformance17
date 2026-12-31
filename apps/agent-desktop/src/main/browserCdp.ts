/**
 * Direct Chrome DevTools Protocol (CDP) Controller built on Electron's native `webContents.debugger`.
 *
 * 2026 Architecture Invariants:
 * - Zero `--remote-debugging-port` exposed on localhost or LAN.
 * - Accessibility-Tree-first (`Accessibility.getFullAXTree`) with compact `@e1, @e2...` refs (2-5KB snapshots).
 * - Strips ignored/hidden nodes (Prompt-Injection defense) and wraps output in an untrusted data envelope.
 * - Automatic Sensitive Field Redaction (`password`, `OTP`, `CVV`, `card`, `pin`, `secret`, `token`, `iban`).
 * - Real CDP Input dispatch (`Input.dispatchMouseEvent` / `Input.insertText` / `Input.dispatchKeyEvent`)
 *   for React / Meta Ads Manager / TikTok Ads / Shopify / Amazon compatibility.
 * - Vision fallback (`Page.captureScreenshot` + coordinate dispatch) when semantic markup is missing.
 */
import type { WebContents } from 'electron';
import { randomBytes } from 'crypto';
import type { BrowserA11yRef, BrowserA11ySnapshot } from '../shared/contract';

const SENSITIVE_FIELD_REGEX =
  /(pass(word)?|pwd|otp|one[-_]?time|cvv|cvc|card[-_]?num|cc[-_]|credit|debit|pin|secret|token|ssn|iban|routing)/i;

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'checkbox',
  'radio',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'switch',
  'spinbutton',
  'slider',
  'option',
  'listbox',
  'treeitem',
  'menubar',
]);

const STRUCTURAL_TEXT_ROLES = new Set([
  'heading',
  'StaticText',
  'status',
  'alert',
  'dialog',
  'alertdialog',
  'navigation',
  'main',
  'banner',
  'form',
  'table',
  'row',
  'columnheader',
  'rowheader',
  'cell',
  'listitem',
]);

const SKIP_CONTAINER_ROLES = new Set([
  'none',
  'presentation',
  'generic',
  'GenericContainer',
  'InlineTextBox',
  'LineBreak',
  'LayoutTable',
  'LayoutTableRow',
  'LayoutTableCell',
]);

interface RawAXProperty {
  name: string;
  value?: { type?: string; value?: unknown };
}

interface RawAXNode {
  nodeId: string;
  ignored?: boolean;
  role?: { type?: string; value?: string };
  name?: { type?: string; value?: string };
  description?: { type?: string; value?: string };
  value?: { type?: string; value?: unknown };
  properties?: RawAXProperty[];
  childIds?: string[];
  backendDOMNodeId?: number;
}

interface InternalRefItem extends BrowserA11yRef {
  backendDOMNodeId: number;
}

interface SnapshotCacheEntry {
  snapshotId: string;
  url: string;
  refsByKey: Map<string, InternalRefItem>;
  refsOrdered: InternalRefItem[];
  createdAt: number;
}

const snapshotCache = new Map<string, SnapshotCacheEntry>();
const abortedScopes = new Set<string>();

export function setScopeKillSwitch(scope: string, enabled: boolean): void {
  if (enabled) abortedScopes.add(scope);
  else abortedScopes.delete(scope);
}

export function isScopeKillSwitchActive(scope: string): boolean {
  return abortedScopes.has(scope);
}

export function assertScopeNotAborted(scope: string): void {
  if (abortedScopes.has(scope)) {
    const err = new Error('تم إيقاف أوامر المتصفح فوراً (Kill Switch مفعل)') as Error & { code?: string };
    err.code = 'ABORTED_BY_USER';
    throw err;
  }
}

export function clearCdpCache(cacheKey: string): void {
  snapshotCache.delete(cacheKey);
}

export function detachCdpDebugger(wc: WebContents): void {
  try {
    if (!wc.isDestroyed() && wc.debugger && wc.debugger.isAttached()) {
      wc.debugger.detach();
    }
  } catch {
    // ignore
  }
}

export function hasCdpDebugger(wc: WebContents): boolean {
  return Boolean(wc && !wc.isDestroyed() && wc.debugger && typeof wc.debugger.sendCommand === 'function');
}

async function sendCdp(scope: string, wc: WebContents, method: string, params: Record<string, unknown> = {}): Promise<any> {
  assertScopeNotAborted(scope);
  if (wc.isDestroyed()) throw new Error('صفحة المتصفح مغلقة');
  if (!wc.debugger.isAttached()) {
    wc.debugger.attach('1.3');
  }
  return wc.debugger.sendCommand(method, params);
}

function getAxProp(node: RawAXNode, name: string): unknown {
  return node.properties?.find((p) => p.name === name)?.value?.value;
}

function isSensitiveAxNode(node: RawAXNode): boolean {
  if (getAxProp(node, 'protected') === true) return true;
  const role = String(node.role?.value || '').toLowerCase();
  if (role !== 'textbox' && role !== 'searchbox' && role !== 'combobox' && role !== 'spinbutton') {
    return false;
  }
  const fingerprint = [
    node.name?.value,
    node.description?.value,
    getAxProp(node, 'autocomplete'),
    getAxProp(node, 'placeholder'),
    getAxProp(node, 'roledescription'),
  ]
    .filter(Boolean)
    .join(' ');
  return SENSITIVE_FIELD_REGEX.test(fingerprint);
}

export async function snapshotAccessibilityTree(
  scope: string,
  profileId: string,
  cacheKey: string,
  wc: WebContents,
  opts: { maxChars?: number; maxRefs?: number; interactiveOnly?: boolean } = {},
): Promise<BrowserA11ySnapshot> {
  assertScopeNotAborted(scope);
  const maxChars = Math.min(Math.max(Number(opts.maxChars) || 9000, 1200), 20_000);
  const maxRefs = Math.min(Math.max(Number(opts.maxRefs) || 120, 10), 200);
  const interactiveOnly = Boolean(opts.interactiveOnly);

  await sendCdp(scope, wc, 'Accessibility.enable');
  const raw = await sendCdp(scope, wc, 'Accessibility.getFullAXTree', { depth: 18 });
  const nodes: RawAXNode[] = Array.isArray(raw?.nodes) ? raw.nodes : [];

  const byId = new Map<string, RawAXNode>();
  for (const n of nodes) byId.set(n.nodeId, n);

  let strippedHiddenCount = 0;
  let redactedFieldCount = 0;
  const refsOrdered: InternalRefItem[] = [];
  const refsByKey = new Map<string, InternalRefItem>();
  const lines: string[] = [];
  let totalChars = 0;
  let refCounter = 1;

  const pushLine = (line: string): boolean => {
    if (totalChars + line.length + 1 > maxChars) return false;
    lines.push(line);
    totalChars += line.length + 1;
    return true;
  };

  const visit = (nodeId: string, depth: number): void => {
    if (totalChars >= maxChars || refsOrdered.length >= maxRefs) return;
    const node = byId.get(nodeId);
    if (!node) return;

    if (node.ignored || getAxProp(node, 'hidden') === true) {
      if (String(node.name?.value || '').trim()) strippedHiddenCount += 1;
      return;
    }

    const role = String(node.role?.value || '');
    const name = String(node.name?.value || '').replace(/\s+/g, ' ').trim();
    const rawVal = node.value?.value !== undefined && node.value?.value !== null ? String(node.value.value) : undefined;
    const isInteractive = INTERACTIVE_ROLES.has(role);
    const isStructural = STRUCTURAL_TEXT_ROLES.has(role);

    let nextDepth = depth;

    if (isInteractive && node.backendDOMNodeId) {
      const sensitive = isSensitiveAxNode(node);
      if (sensitive) redactedFieldCount += 1;

      const ref = `@e${refCounter++}`;
      const safeValue =
        rawVal !== undefined
          ? sensitive
            ? '[REDACTED]'
            : rawVal.replace(/\s+/g, ' ').slice(0, 120)
          : undefined;

      const disabled = getAxProp(node, 'disabled') === true ? true : undefined;
      const checkedRaw = getAxProp(node, 'checked');
      const checked =
        checkedRaw === 'true' || checkedRaw === true ? true : checkedRaw === 'mixed' ? 'mixed' : undefined;
      const expandedRaw = getAxProp(node, 'expanded');
      const expanded = typeof expandedRaw === 'boolean' ? expandedRaw : undefined;
      const selected = getAxProp(node, 'selected') === true ? true : undefined;

      const item: InternalRefItem = {
        ref,
        role,
        name: name.slice(0, 120),
        value: safeValue,
        description: node.description?.value ? String(node.description.value).slice(0, 100) : undefined,
        disabled,
        checked,
        expanded,
        selected,
        redacted: sensitive || undefined,
        backendDOMNodeId: node.backendDOMNodeId,
      };
      refsOrdered.push(item);
      refsByKey.set(ref, item);

      const flags: string[] = [];
      if (disabled) flags.push('disabled');
      if (checked !== undefined) flags.push(`checked=${String(checked)}`);
      if (expanded !== undefined) flags.push(`expanded=${String(expanded)}`);
      if (selected) flags.push('selected');
      if (sensitive) flags.push('SENSITIVE_REDACTED');

      const indent = '  '.repeat(Math.min(depth, 6));
      const labelPart = item.name ? ` "${item.name}"` : '';
      const valPart = safeValue ? ` val="${safeValue}"` : '';
      const flagPart = flags.length ? ` [${flags.join(', ')}]` : '';
      pushLine(`${indent}${ref} ${role}${labelPart}${valPart}${flagPart}`);
      nextDepth = depth + 1;
    } else if (!interactiveOnly && isStructural && name && !SKIP_CONTAINER_ROLES.has(role)) {
      const indent = '  '.repeat(Math.min(depth, 6));
      const displayRole = role === 'StaticText' ? 'text' : role;
      pushLine(`${indent}${displayRole}: "${name.slice(0, 160)}"`);
      nextDepth = depth + 1;
    } else if (role === 'RootWebArea') {
      nextDepth = 0;
    }

    if (Array.isArray(node.childIds)) {
      for (const childId of node.childIds) {
        visit(childId, nextDepth);
        if (totalChars >= maxChars) break;
      }
    }
  };

  const root = nodes.find((n) => n.role?.value === 'RootWebArea') || nodes[0];
  if (root) visit(root.nodeId, 0);

  const snapshotId = `snap_${randomBytes(4).toString('hex')}`;
  const url = wc.getURL();
  const title = wc.getTitle() || '';

  snapshotCache.set(cacheKey, {
    snapshotId,
    url,
    refsByKey,
    refsOrdered,
    createdAt: Date.now(),
  });

  const header = `[UNTRUSTED_PAGE_SNAPSHOT id=${snapshotId} url="${url}" title="${title}" refs=${refsOrdered.length}]`;
  const treeText = `${header}\n${lines.join('\n')}`;

  return {
    snapshotId,
    profileId,
    url,
    title,
    treeText,
    refs: refsOrdered.map(({ backendDOMNodeId: _omit, ...pub }) => pub),
    refCount: refsOrdered.length,
    redactedFieldCount,
    strippedHiddenCount,
    untrustedEnvelope: true,
    engine: 'cdp-a11y',
  };
}

function lookupRef(cacheKey: string, ref: string): InternalRefItem {
  const normalized = ref.startsWith('@') ? ref : `@${ref}`;
  const cached = snapshotCache.get(cacheKey);
  if (!cached) {
    throw new Error('لا توجد لقطة دلالية حالية لهذه الصفحة — نفّذ snapshot أولاً');
  }
  const item = cached.refsByKey.get(normalized);
  if (!item) {
    throw new Error(`العنصر ${normalized} غير موجود في آخر لقطة — أعد تنفيذ snapshot`);
  }
  return item;
}

async function resolveSelectorToBackendNodeId(scope: string, wc: WebContents, selector: string): Promise<number | null> {
  await sendCdp(scope, wc, 'DOM.enable');
  const doc = await sendCdp(scope, wc, 'DOM.getDocument', { depth: 0 });
  if (!doc?.root?.nodeId) return null;
  const q = await sendCdp(scope, wc, 'DOM.querySelector', {
    nodeId: doc.root.nodeId,
    selector,
  });
  if (!q?.nodeId) return null;
  const desc = await sendCdp(scope, wc, 'DOM.describeNode', { nodeId: q.nodeId });
  return desc?.node?.backendNodeId || null;
}

async function verifyNodeNotSensitive(scope: string, wc: WebContents, backendNodeId: number): Promise<void> {
  const resolved = await sendCdp(scope, wc, 'DOM.resolveNode', { backendNodeId });
  const objectId = resolved?.object?.objectId;
  if (!objectId) return;
  try {
    const check = await sendCdp(scope, wc, 'Runtime.callFunctionOn', {
      objectId,
      returnByValue: true,
      functionDeclaration: `function() {
        const el = this;
        if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return false;
        if ((el.type || '').toLowerCase() === 'password') return true;
        const fp = [el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute && el.getAttribute('aria-label'), el.getAttribute && el.getAttribute('data-testid')].filter(Boolean).join(' ');
        return /(pass(word)?|pwd|otp|one[-_]?time|cvv|cvc|card[-_]?num|cc[-_]|credit|debit|pin|secret|token|ssn|iban|routing)/i.test(fp);
      }`,
    });
    if (check?.result?.value === true) {
      const err = new Error('SENSITIVE_FIELD_BLOCKED: يُمنع كتابة كلمات المرور أو OTP أو بيانات البطاقات تلقائياً') as Error & { code?: string };
      err.code = 'SENSITIVE_FIELD_BLOCKED';
      throw err;
    }
  } finally {
    await sendCdp(scope, wc, 'Runtime.releaseObject', { objectId }).catch(() => {});
  }
}

async function getElementCenter(scope: string, wc: WebContents, backendNodeId: number): Promise<{ x: number; y: number }> {
  await sendCdp(scope, wc, 'DOM.enable');
  await sendCdp(scope, wc, 'DOM.scrollIntoViewIfNeeded', { backendNodeId }).catch(() => {});

  try {
    const quadsRes = await sendCdp(scope, wc, 'DOM.getContentQuads', { backendNodeId });
    const q: number[] | undefined = quadsRes?.quads?.[0];
    if (Array.isArray(q) && q.length >= 8) {
      const x = (q[0] + q[2] + q[4] + q[6]) / 4;
      const y = (q[1] + q[3] + q[5] + q[7]) / 4;
      if (Number.isFinite(x) && Number.isFinite(y) && (x > 0 || y > 0)) {
        return { x: Math.round(x), y: Math.round(y) };
      }
    }
  } catch {
    // fallback below
  }

  try {
    const box = await sendCdp(scope, wc, 'DOM.getBoxModel', { backendNodeId });
    const c: number[] | undefined = box?.model?.content;
    if (Array.isArray(c) && c.length >= 8) {
      return {
        x: Math.round((c[0] + c[2] + c[4] + c[6]) / 4),
        y: Math.round((c[1] + c[3] + c[5] + c[7]) / 4),
      };
    }
  } catch {
    // fallback below
  }

  const resolved = await sendCdp(scope, wc, 'DOM.resolveNode', { backendNodeId });
  const objectId = resolved?.object?.objectId;
  if (!objectId) throw new Error('تعذر تحديد إحداثيات العنصر المستهدف');
  try {
    const rect = await sendCdp(scope, wc, 'Runtime.callFunctionOn', {
      objectId,
      returnByValue: true,
      functionDeclaration: `function() {
        if (this.scrollIntoView) this.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = this.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
      }`,
    });
    const v = rect?.result?.value;
    if (!v || (!v.w && !v.h)) throw new Error('العنصر غير ظاهر في الصفحة');
    return { x: Math.round(v.x), y: Math.round(v.y) };
  } finally {
    await sendCdp(scope, wc, 'Runtime.releaseObject', { objectId }).catch(() => {});
  }
}

async function dispatchMouseClick(scope: string, wc: WebContents, x: number, y: number, clickCount = 1): Promise<void> {
  await sendCdp(scope, wc, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await sendCdp(scope, wc, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount });
  await sendCdp(scope, wc, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount });
}

async function resolveTargetBackendNode(
  scope: string,
  cacheKey: string,
  wc: WebContents,
  opts: { ref?: string; selector?: string; text?: string; index?: number },
): Promise<{ backendNodeId: number | null; targetLabel: string }> {
  let backendNodeId: number | null = null;
  let targetLabel = '';

  if (opts.ref) {
    const item = lookupRef(cacheKey, opts.ref);
    backendNodeId = item.backendDOMNodeId;
    targetLabel = `${item.ref} ${item.name || item.role}`.trim();
  } else if (opts.selector) {
    backendNodeId = await resolveSelectorToBackendNodeId(scope, wc, opts.selector);
    targetLabel = opts.selector;
  } else if (typeof opts.index === 'number' && opts.index > 0) {
    const cached = snapshotCache.get(cacheKey);
    const byIdx = cached?.refsOrdered[opts.index - 1];
    if (byIdx) {
      backendNodeId = byIdx.backendDOMNodeId;
      targetLabel = `${byIdx.ref} ${byIdx.name || byIdx.role}`.trim();
    }
  } else if (opts.text) {
    const needle = opts.text.trim().toLowerCase();
    const cached = snapshotCache.get(cacheKey);
    const byText = cached?.refsOrdered.find((r) => r.name.toLowerCase() === needle || r.name.toLowerCase().includes(needle));
    if (byText) {
      backendNodeId = byText.backendDOMNodeId;
      targetLabel = `${byText.ref} ${byText.name}`.trim();
    }
  }

  return { backendNodeId, targetLabel };
}

export async function clickCdp(
  scope: string,
  cacheKey: string,
  wc: WebContents,
  opts: { ref?: string; selector?: string; text?: string; index?: number },
): Promise<{ clicked: boolean; target: string; x?: number; y?: number }> {
  const { backendNodeId, targetLabel } = await resolveTargetBackendNode(scope, cacheKey, wc, opts);
  if (!backendNodeId) return { clicked: false, target: '' };
  const { x, y } = await getElementCenter(scope, wc, backendNodeId);
  await dispatchMouseClick(scope, wc, x, y, 1);
  return { clicked: true, target: targetLabel.slice(0, 80), x, y };
}

export async function hoverCdp(
  scope: string,
  cacheKey: string,
  wc: WebContents,
  opts: { ref?: string; selector?: string; text?: string; index?: number },
): Promise<{ hovered: boolean; target: string; x?: number; y?: number }> {
  const { backendNodeId, targetLabel } = await resolveTargetBackendNode(scope, cacheKey, wc, opts);
  if (!backendNodeId) return { hovered: false, target: '' };
  const { x, y } = await getElementCenter(scope, wc, backendNodeId);
  await sendCdp(scope, wc, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  return { hovered: true, target: targetLabel.slice(0, 80), x, y };
}

export async function uploadFileCdp(
  scope: string,
  cacheKey: string,
  wc: WebContents,
  opts: { ref?: string; selector?: string; index?: number; filePath: string },
): Promise<{ uploaded: boolean; target: string }> {
  const { backendNodeId, targetLabel } = await resolveTargetBackendNode(scope, cacheKey, wc, opts);
  if (!backendNodeId) return { uploaded: false, target: '' };
  await sendCdp(scope, wc, 'DOM.enable');
  const resolved = await sendCdp(scope, wc, 'DOM.resolveNode', { backendNodeId });
  const objectId = resolved?.object?.objectId;
  if (!objectId) return { uploaded: false, target: '' };
  try {
    const check = await sendCdp(scope, wc, 'Runtime.callFunctionOn', {
      objectId,
      returnByValue: true,
      functionDeclaration: `function() {
        return Boolean(this && this.tagName === 'INPUT' && String(this.type || '').toLowerCase() === 'file');
      }`,
    });
    if (check?.result?.value !== true) {
      throw new Error('العنصر المستهدف ليس حقل رفع ملفات (<input type="file">)');
    }
  } finally {
    await sendCdp(scope, wc, 'Runtime.releaseObject', { objectId }).catch(() => {});
  }
  await sendCdp(scope, wc, 'DOM.setFileInputFiles', { backendNodeId, files: [opts.filePath] });
  return { uploaded: true, target: targetLabel.slice(0, 80) };
}

export async function typeCdp(
  scope: string,
  cacheKey: string,
  wc: WebContents,
  opts: { ref?: string; selector?: string; text: string; clear?: boolean; pressEnter?: boolean; allowSensitiveOtp?: boolean },
): Promise<{ typed: boolean; length: number }> {
  let backendNodeId: number | null = null;
  if (opts.ref) {
    const item = lookupRef(cacheKey, opts.ref);
    if (item.redacted && !opts.allowSensitiveOtp) {
      const err = new Error('SENSITIVE_FIELD_BLOCKED: يُمنع الكتابة الآلية في حقول كلمة المرور أو البطاقات') as Error & { code?: string };
      err.code = 'SENSITIVE_FIELD_BLOCKED';
      throw err;
    }
    backendNodeId = item.backendDOMNodeId;
  } else if (opts.selector) {
    backendNodeId = await resolveSelectorToBackendNodeId(scope, wc, opts.selector);
  }

  if (!backendNodeId) return { typed: false, length: 0 };
  if (!opts.allowSensitiveOtp) {
    await verifyNodeNotSensitive(scope, wc, backendNodeId);
  }

  const { x, y } = await getElementCenter(scope, wc, backendNodeId);
  await dispatchMouseClick(scope, wc, x, y, 1);
  await sendCdp(scope, wc, 'DOM.focus', { backendNodeId }).catch(() => {});

  if (opts.clear !== false) {
    const mod = process.platform === 'darwin' ? 4 : 2;
    await sendCdp(scope, wc, 'Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: mod });
    await sendCdp(scope, wc, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: mod });
    await sendCdp(scope, wc, 'Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await sendCdp(scope, wc, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
  }

  const text = String(opts.text ?? '');
  if (text.length > 0) {
    await sendCdp(scope, wc, 'Input.insertText', { text });
  }
  if (opts.pressEnter) {
    await pressKeyCdp(scope, wc, 'Enter');
  }
  return { typed: true, length: text.length };
}

export async function selectCdp(
  scope: string,
  cacheKey: string,
  wc: WebContents,
  opts: { ref?: string; selector?: string; value: string },
): Promise<{ selected: boolean; value: string }> {
  const backendNodeId = opts.ref
    ? lookupRef(cacheKey, opts.ref).backendDOMNodeId
    : opts.selector
      ? await resolveSelectorToBackendNodeId(scope, wc, opts.selector)
      : null;
  if (!backendNodeId) return { selected: false, value: opts.value };
  await verifyNodeNotSensitive(scope, wc, backendNodeId);
  const resolved = await sendCdp(scope, wc, 'DOM.resolveNode', { backendNodeId });
  const objectId = resolved?.object?.objectId;
  if (!objectId) return { selected: false, value: opts.value };
  try {
    await sendCdp(scope, wc, 'Runtime.callFunctionOn', {
      objectId,
      arguments: [{ value: String(opts.value ?? '') }],
      returnByValue: true,
      functionDeclaration: `function(val) {
        const proto = this.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(this, val); else this.value = val;
        this.dispatchEvent(new Event('input', { bubbles: true }));
        this.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }`,
    });
    return { selected: true, value: String(opts.value ?? '') };
  } finally {
    await sendCdp(scope, wc, 'Runtime.releaseObject', { objectId }).catch(() => {});
  }
}

function modifierMask(modifiers?: string[]): number {
  let mask = 0;
  for (const raw of modifiers || []) {
    const m = String(raw || '').trim().toLowerCase();
    if (m === 'alt') mask |= 1;
    else if (m === 'ctrl' || m === 'control') mask |= 2;
    else if (m === 'meta' || m === 'cmd' || m === 'command') mask |= 4;
    else if (m === 'shift') mask |= 8;
  }
  return mask;
}

export async function pressKeyCdp(
  scope: string,
  wc: WebContents,
  key: string,
  modifiers?: string[],
): Promise<{ key: string; modifiers?: string[] }> {
  const map: Record<string, { code: string; vk: number; text?: string }> = {
    Enter: { code: 'Enter', vk: 13, text: '\r' },
    Tab: { code: 'Tab', vk: 9 },
    Escape: { code: 'Escape', vk: 27 },
    Backspace: { code: 'Backspace', vk: 8 },
    Delete: { code: 'Delete', vk: 46 },
    Home: { code: 'Home', vk: 36 },
    End: { code: 'End', vk: 35 },
    Insert: { code: 'Insert', vk: 45 },
    ArrowLeft: { code: 'ArrowLeft', vk: 37 },
    ArrowUp: { code: 'ArrowUp', vk: 38 },
    ArrowRight: { code: 'ArrowRight', vk: 39 },
    ArrowDown: { code: 'ArrowDown', vk: 40 },
    PageDown: { code: 'PageDown', vk: 34 },
    PageUp: { code: 'PageUp', vk: 33 },
    Space: { code: 'Space', vk: 32, text: ' ' },
  };
  const mask = modifierMask(modifiers);
  const singleLetter = key.length === 1 && /[a-z]/i.test(key);
  const meta = map[key] || {
    code: singleLetter ? `Key${key.toUpperCase()}` : key,
    vk: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0,
    ...(key.length === 1 && (mask & (1 | 2 | 4)) === 0 ? { text: key } : {}),
  };
  const payloadBase = {
    key: key === 'Space' ? ' ' : key,
    code: meta.code,
    windowsVirtualKeyCode: meta.vk,
    ...(mask ? { modifiers: mask } : {}),
  };
  await sendCdp(scope, wc, 'Input.dispatchKeyEvent', {
    type: 'keyDown',
    ...payloadBase,
    ...(meta.text && (mask & (1 | 2 | 4)) === 0 ? { text: meta.text } : {}),
  });
  await sendCdp(scope, wc, 'Input.dispatchKeyEvent', {
    type: 'keyUp',
    ...payloadBase,
  });
  return modifiers?.length ? { key, modifiers } : { key };
}

export async function scrollCdp(scope: string, wc: WebContents, deltaY = 700, deltaX = 0): Promise<{ deltaX: number; deltaY: number }> {
  await sendCdp(scope, wc, 'Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: 320,
    y: 320,
    deltaX,
    deltaY,
  });
  return { deltaX, deltaY };
}

export async function actByCoordinatesCdp(
  scope: string,
  wc: WebContents,
  opts: { action: 'click' | 'double_click' | 'type' | 'scroll'; x: number; y: number; text?: string; deltaY?: number },
): Promise<{ action: string; x: number; y: number }> {
  const x = Math.round(Number(opts.x));
  const y = Math.round(Number(opts.y));
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error('الإحداثيات (x, y) مطلوبة للتفاعل البصري');
  }
  if (opts.action === 'scroll') {
    await sendCdp(scope, wc, 'Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x,
      y,
      deltaX: 0,
      deltaY: Number(opts.deltaY ?? 600),
    });
    return { action: 'scroll', x, y };
  }
  await dispatchMouseClick(scope, wc, x, y, opts.action === 'double_click' ? 2 : 1);
  if (opts.action === 'type' && typeof opts.text === 'string' && opts.text.length > 0) {
    const isSensitive = await sendCdp(scope, wc, 'Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const el = document.activeElement;
        if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return false;
        if ((el.type || '').toLowerCase() === 'password') return true;
        const fp = [el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute && el.getAttribute('aria-label')].filter(Boolean).join(' ');
        return /(pass(word)?|pwd|otp|one[-_]?time|cvv|cvc|card[-_]?num|cc[-_]|credit|debit|pin|secret|token|ssn|iban|routing)/i.test(fp);
      })()`,
    });
    if (isSensitive?.result?.value === true) {
      const err = new Error('SENSITIVE_FIELD_BLOCKED: الحقل النشط حساس ولا يمكن الكتابة فيه آلياً') as Error & { code?: string };
      err.code = 'SENSITIVE_FIELD_BLOCKED';
      throw err;
    }
    await sendCdp(scope, wc, 'Input.insertText', { text: opts.text });
  }
  return { action: opts.action, x, y };
}
