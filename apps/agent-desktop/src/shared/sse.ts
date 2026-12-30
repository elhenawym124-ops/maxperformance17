import type { ChatStreamEvent } from './contract';

/** One complete Server-Sent-Events frame. */
export interface SseFrame {
  event: string | null;
  data: string;
  /** SSE `id:` sequence from the server (resumable streams); null when absent. */
  id: number | null;
}

/**
 * Incremental SSE parser for `data:` frames (tolerates `event:`/`id:` lines, comments and CRLF).
 * Pure and dependency-free so it runs in the main process and in unit tests.
 */
export class SseParser {
  private buffer = '';

  /** Feed decoded text; returns every complete frame it contained. */
  push(chunk: string): SseFrame[] {
    this.buffer += chunk;
    this.buffer = this.buffer.replace(/\r\n/g, '\n');
    const frames: SseFrame[] = [];
    let boundary = this.buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const raw = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      const frame = SseParser.consume(raw);
      if (frame) frames.push(frame);
      boundary = this.buffer.indexOf('\n\n');
    }
    return frames;
  }

  /** Returns a trailing frame when the stream ends without a final blank line. */
  flush(): SseFrame | null {
    if (!this.buffer.trim()) {
      this.buffer = '';
      return null;
    }
    const raw = this.buffer;
    this.buffer = '';
    return SseParser.consume(raw);
  }

  private static consume(raw: string): SseFrame | null {
    let event: string | null = null;
    let id: number | null = null;
    const data: string[] = [];
    for (const line of raw.split('\n')) {
      if (line.startsWith(':')) continue; // keep-alive comment
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('id:')) {
        const seq = parseInt(line.slice(3).trim(), 10);
        if (Number.isFinite(seq)) id = seq;
      } else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    // Event-only or empty frames carry nothing to deliver.
    return data.length ? { event, data: data.join('\n'), id } : null;
  }
}

/** Maps an SSE frame to the typed chat event; unknown types pass through, junk is dropped. */
export function toChatStreamEvent(frame: SseFrame): ChatStreamEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(frame.data);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  const type = typeof record.type === 'string' ? record.type : frame.event;
  if (!type) return null;

  switch (type) {
    case 'session_ready':
      return {
        type,
        sessionId: String(record.sessionId ?? ''),
        ...(record.mode ? { mode: record.mode as 'manager' | 'customer_preview' } : {}),
      };
    case 'run_started':
      return {
        type,
        ...(record.thread_id ? { thread_id: String(record.thread_id) } : {}),
        ...(record.run_id ? { run_id: String(record.run_id) } : {}),
      };
    case 'reconnecting':
      return { type, attempt: Number(record.attempt ?? 1) };
    case 'tool_call_start':
      return {
        type,
        tool: String(record.tool ?? ''),
        ...(record.call_id ? { call_id: String(record.call_id) } : {}),
        ...(record.args_preview && typeof record.args_preview === 'object'
          ? { args_preview: record.args_preview as Record<string, unknown> }
          : {}),
      };
    case 'tool_call_end': {
      const callId = record.call_id ?? record.id;
      return {
        type,
        ...(callId ? { call_id: String(callId) } : {}),
        ...(record.tool ? { tool: String(record.tool) } : {}),
        ...(record.status ? { status: String(record.status) } : {}),
        ...(typeof record.duration_ms === 'number' ? { duration_ms: record.duration_ms } : {}),
        ...(record.result_summary ? { result_summary: String(record.result_summary) } : {}),
      };
    }
    case 'text_delta':
      return {
        type,
        delta: String(record.delta ?? ''),
        ...(record.replace ? { replace: true } : {}),
      };
    case 'approval_required':
      return {
        type,
        draft_id: String(record.draft_id ?? ''),
        ...(record.action_type ? { action_type: String(record.action_type) } : {}),
        ...(record.action_args !== undefined ? { action_args: record.action_args } : {}),
      };
    case 'run_finished':
      return {
        type,
        ...(record.reply !== undefined ? { reply: String(record.reply) } : {}),
        ...(Array.isArray(record.tool_calls) ? { tool_calls: record.tool_calls } : {}),
        ...(record.status ? { status: String(record.status) } : {}),
        ...(record.error ? { error: String(record.error) } : {}),
      };
    case 'run_error':
      return { type, error: String(record.error ?? 'تعذر إرسال الرسالة للوكيل') };
    default:
      return { type: 'unknown', event: type, data: record };
  }
}
