// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { WebContents } from 'electron';
import {
  buildRecordedBatchSteps,
  clearBrowserRecording,
  getBrowserRecordingState,
  parseRecordedConsoleMessage,
  startBrowserRecording,
  stopBrowserRecording,
} from './browserRecorder';

describe('browserRecorder — Teach / Record Macro Engine', () => {
  it('parses recorded DOM console messages and strictly redacts sensitive fields', () => {
    expect(parseRecordedConsoleMessage('normal log')).toBeNull();

    const click = parseRecordedConsoleMessage(
      '__MAXP_REC__:{"action":"click","selector":"#create-btn","label":"إنشاء حملة"}',
    );
    expect(click).toEqual({ action: 'click', selector: '#create-btn', label: 'إنشاء حملة' });

    // Even if a sensitive field somehow passed text, the parser redacts it fail-closed
    const pwd = parseRecordedConsoleMessage(
      '__MAXP_REC__:{"action":"type","selector":"#pwd","label":"كلمة المرور","text":"Secret123!"}',
    );
    expect(pwd).toEqual({
      action: 'type',
      selector: '#pwd',
      label: 'كلمة المرور',
      text: '[REDACTED]',
      redacted: true,
    });
  });

  it('records user steps live, coalesces same-field typing, cleans up listeners on stop, and builds safe batch steps', () => {
    const handlers = new Map<string, Set<(...args: any[]) => void>>();
    const execCalls: string[] = [];
    const wc = {
      isDestroyed: () => false,
      getURL: () => 'https://adsmanager.facebook.com/campaigns',
      on: (ev: string, fn: (...args: any[]) => void) => {
        if (!handlers.has(ev)) handlers.set(ev, new Set());
        handlers.get(ev)!.add(fn);
      },
      removeListener: (ev: string, fn: (...args: any[]) => void) => {
        handlers.get(ev)?.delete(fn);
      },
      executeJavaScript: vi.fn(async (code: string) => {
        execCalls.push(code);
        return true;
      }),
    } as unknown as WebContents;

    const emit = (ev: string, ...args: unknown[]) => {
      for (const fn of handlers.get(ev) || []) fn(...args);
    };

    const changes: number[] = [];
    const startSt = startBrowserRecording('scope-rec', 'meta', wc, (st) => changes.push(st.steps.length));
    expect(startSt.recording).toBe(true);
    expect(startSt.steps).toHaveLength(1); // initial goto

    emit('console-message', {}, 0, '__MAXP_REC__:{"action":"click","selector":"#new","label":"حملة جديدة"}');
    emit('console-message', {}, 0, '__MAXP_REC__:{"action":"type","selector":"#name","label":"الاسم","text":"ص"}');
    emit('console-message', {}, 0, '__MAXP_REC__:{"action":"type","selector":"#name","label":"الاسم","text":"صيف 2026"}');
    emit('console-message', {}, 0, '__MAXP_REC__:{"action":"type","selector":"#otp","label":"OTP","redacted":true}');
    emit('console-message', {}, 0, '__MAXP_REC__:{"action":"select","selector":"#country","value":"EG"}');

    const stopped = stopBrowserRecording('scope-rec', 'meta');
    expect(stopped.recording).toBe(false);
    // 1 goto + 1 click + 1 coalesced type + 1 redacted otp + 1 select = 5 steps
    expect(stopped.steps).toHaveLength(5);
    expect(handlers.get('console-message')?.size).toBe(0);
    expect(execCalls[execCalls.length - 1]).toContain('__maxpRecCleanup');

    const batch = buildRecordedBatchSteps(stopped.steps);
    expect(batch).toEqual([
      { action: 'goto', url: 'https://adsmanager.facebook.com/campaigns' },
      { action: 'wait_network_idle', idle_ms: 500 },
      { action: 'click', selector: '#new', text: 'حملة جديدة' },
      { action: 'type', selector: '#name', text: 'صيف 2026' },
      { action: 'otp_prompt', selector: '#otp', label: 'OTP' },
      { action: 'select', selector: '#country', value: 'EG' },
    ]);

    const cleared = clearBrowserRecording('scope-rec', 'meta');
    expect(cleared.steps).toEqual([]);
    expect(getBrowserRecordingState('scope-rec', 'meta').steps).toEqual([]);
  });
});
