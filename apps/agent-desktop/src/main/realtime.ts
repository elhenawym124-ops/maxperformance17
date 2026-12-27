/**
 * Persistent SSE realtime client in Electron main process.
 * Listens to `/api/v1/agent/events/stream` across all of the user's companies, pushes live updates
 * to the renderer, triggers instant notifications, and backs off gracefully if the server is offline.
 */
import { companiesCache, session } from './store';
import { notify } from './notifier';
import { sendToRenderer } from './window';
import { kickApprovalWatcher, setRealtimeHealthy } from './watcher';
import {
  handleDesktopCommand,
  startDesktopBridgeHeartbeat,
  stopDesktopBridgeHeartbeat,
  type DesktopCommandFrame,
} from './desktopBridge';
import { IPC_EVENTS, type RealtimeEventPayload } from '../shared/contract';
import { SseParser } from '../shared/sse';

let controller: AbortController | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let running = false;
let backoffMs = 2_000;
/** The companies the open connection listens to. */
let followed = '';

const companyIds = () => [...new Set([session.user?.companyId, ...companiesCache.get().map((c) => c.id)].filter(Boolean))].sort();

function clearReconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
}

function handleFrame(eventName: string, data: Record<string, unknown>) {
  if (eventName === 'connected') {
    backoffMs = 2_000;
    setRealtimeHealthy(true);
    startDesktopBridgeHeartbeat();
    return;
  }
  const payload: RealtimeEventPayload = {
    type: String(data.type || eventName),
    ...data,
  };
  sendToRenderer(IPC_EVENTS.REALTIME_EVENT, payload);

  if (payload.type === 'agent:desktop_command') {
    void handleDesktopCommand(payload as unknown as DesktopCommandFrame);
    return;
  }

  if (payload.type === 'agent:approval_created' || payload.type === 'agent:approval_decided') {
    kickApprovalWatcher();
  } else if (payload.type === 'agent:knowledge_question_created') {
    notify({
      title: 'عميل ينتظر إجابتك',
      body: String(payload.question || 'سؤال جديد بحاجة لتوجيهك ليرد الوكيل على العميل.'),
      clickPayload: { open: 'approvals' },
    });
  } else if (payload.type === 'agent:schedule_run_finished' && payload.failed) {
    notify({
      title: 'فشلت مهمة مجدولة',
      body: String(payload.error || 'تحقق من سجل المهام المجدولة لمراجعة السبب.'),
      clickPayload: { open: 'schedules' },
    });
  } else if (payload.type === 'agent:competitor_diff_detected') {
    notify({
      title: 'تغيير جديد لدى منافس',
      body: String(payload.summary || 'رصد وكيل المنافسين تغيرًا في أسعار أو صفحة منافس.'),
      clickPayload: { open: 'reports' },
    });
  }
}

async function connectLoop() {
  if (!running || !session.isAuthenticated) return;
  const token = session.token;
  const serverUrl = session.serverUrl;
  if (!token || !serverUrl) return;

  followed = companyIds().join(',');
  const qs = followed ? `?companyIds=${encodeURIComponent(followed)}` : '';
  const url = `${serverUrl.replace(/\/+$/, '')}/api/v1/agent/events/stream${qs}`;

  const current = new AbortController();
  controller = current;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
        'x-client': 'maxp-agent-studio',
      },
      signal: current.signal,
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    for (;;) {
      const { value, done } = await reader.read();
      if (done || current.signal.aborted) break;
      const frames = parser.push(decoder.decode(value, { stream: true }));
      for (const frame of frames) {
        try {
          const data = frame.data ? (JSON.parse(frame.data) as Record<string, unknown>) : {};
          handleFrame(frame.event || String(data.type || 'message'), data);
        } catch {
          // ignore malformed keepalive frames
        }
      }
    }
  } catch {
    // Expected during offline/sleep/switch; reconnect with capped backoff.
  } finally {
    // Stopped or replaced: the connection that took over owns the shared state, and only it reconnects.
    if (controller === current) {
      setRealtimeHealthy(false);
      controller = null;
      if (running && session.isAuthenticated) {
        clearReconnect();
        reconnectTimer = setTimeout(() => void connectLoop(), backoffMs);
        backoffMs = Math.min(30_000, backoffMs * 2);
      }
    }
  }
}

export function startRealtimeClient(): void {
  if (running) return;
  running = true;
  backoffMs = 2_000;
  void connectLoop();
}

export function stopRealtimeClient(): void {
  running = false;
  clearReconnect();
  stopDesktopBridgeHeartbeat();
  setRealtimeHealthy(false);
  controller?.abort();
  controller = null;
}

export function restartRealtimeClient(): void {
  stopRealtimeClient();
  if (session.isAuthenticated) startRealtimeClient();
}

/** On a first sign-in the connection opens before the person's other companies are known. */
export function followCompanies(): void {
  if (running && companyIds().join(',') !== followed) restartRealtimeClient();
}
