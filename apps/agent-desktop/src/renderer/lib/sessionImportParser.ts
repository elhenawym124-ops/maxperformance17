export interface ImportedMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ImportedConversation {
  id: string;
  source: 'chatgpt' | 'claude' | 'markdown' | 'json';
  title: string;
  updatedAt?: string;
  messages: ImportedMessage[];
  excerpt: string;
}

function cleanText(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const obj = part as Record<string, unknown>;
          if (typeof obj.text === 'string') return obj.text;
          if (typeof obj.content === 'string') return obj.content;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.parts)) return cleanText(obj.parts);
    if (typeof obj.text === 'string') return obj.text.trim();
  }
  return '';
}

function makeExcerpt(messages: ImportedMessage[]): string {
  const firstUser = messages.find((m) => m.role === 'user') ?? messages[0];
  if (!firstUser) return '';
  return firstUser.content.replace(/\s+/g, ' ').slice(0, 140);
}

function parseChatGptExport(data: unknown[]): ImportedConversation[] {
  const results: ImportedConversation[] = [];
  for (let i = 0; i < data.length; i += 1) {
    const row = data[i];
    if (!row || typeof row !== 'object') continue;
    const obj = row as Record<string, unknown>;
    const mapping = obj.mapping as Record<string, Record<string, unknown>> | undefined;
    if (!mapping || typeof mapping !== 'object') continue;

    // Walk backwards from current_node to root for linear active branch, or fall back to mapping order.
    const chain: Record<string, unknown>[] = [];
    const visited = new Set<string>();
    let curId = typeof obj.current_node === 'string' ? obj.current_node : '';
    while (curId && mapping[curId] && !visited.has(curId)) {
      visited.add(curId);
      chain.push(mapping[curId]);
      const parent = mapping[curId].parent;
      curId = typeof parent === 'string' ? parent : '';
    }
    const ordered = chain.length > 0 ? chain.reverse() : Object.values(mapping);

    const messages: ImportedMessage[] = [];
    for (const node of ordered) {
      const msg = node?.message as Record<string, unknown> | undefined;
      if (!msg) continue;
      const author = (msg.author as Record<string, unknown> | undefined)?.role;
      if (author !== 'user' && author !== 'assistant') continue;
      const text = cleanText(msg.content);
      if (!text) continue;
      messages.push({ role: author, content: text });
    }

    if (messages.length === 0) continue;
    const ts = typeof obj.update_time === 'number' ? new Date(obj.update_time * 1000).toISOString() : undefined;
    results.push({
      id: String(obj.id || `chatgpt-${i}`),
      source: 'chatgpt',
      title: String(obj.title || `محادثة ChatGPT #${i + 1}`).trim(),
      updatedAt: ts,
      messages,
      excerpt: makeExcerpt(messages),
    });
  }
  return results;
}

function parseClaudeExport(data: unknown[]): ImportedConversation[] {
  const results: ImportedConversation[] = [];
  for (let i = 0; i < data.length; i += 1) {
    const row = data[i];
    if (!row || typeof row !== 'object') continue;
    const obj = row as Record<string, unknown>;
    const rawMsgs = Array.isArray(obj.chat_messages) ? obj.chat_messages : null;
    if (!rawMsgs) continue;

    const messages: ImportedMessage[] = [];
    for (const raw of rawMsgs) {
      if (!raw || typeof raw !== 'object') continue;
      const m = raw as Record<string, unknown>;
      const sender = String(m.sender || m.role || '').toLowerCase();
      const role: 'user' | 'assistant' | null =
        sender === 'human' || sender === 'user'
          ? 'user'
          : sender === 'assistant' || sender === 'claude'
            ? 'assistant'
            : null;
      if (!role) continue;
      const text = cleanText(m.text ?? m.content);
      if (!text) continue;
      messages.push({ role, content: text });
    }

    if (messages.length === 0) continue;
    results.push({
      id: String(obj.uuid || obj.id || `claude-${i}`),
      source: 'claude',
      title: String(obj.name || obj.title || `محادثة Claude #${i + 1}`).trim(),
      updatedAt: typeof obj.updated_at === 'string' ? obj.updated_at : undefined,
      messages,
      excerpt: makeExcerpt(messages),
    });
  }
  return results;
}

function parseGenericJsonMessages(data: unknown, fallbackTitle: string): ImportedConversation[] {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).messages)
      ? ((data as Record<string, unknown>).messages as unknown[])
      : null;
  if (!list) return [];
  const messages: ImportedMessage[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const roleRaw = String(m.role || m.sender || '').toLowerCase();
    const role: 'user' | 'assistant' | null =
      roleRaw === 'user' || roleRaw === 'human'
        ? 'user'
        : roleRaw === 'assistant' || roleRaw === 'agent' || roleRaw === 'model'
          ? 'assistant'
          : null;
    if (!role) continue;
    const text = cleanText(m.content ?? m.text);
    if (!text) continue;
    messages.push({ role, content: text });
  }
  if (messages.length === 0) return [];
  return [
    {
      id: 'json-0',
      source: 'json',
      title:
        data && typeof data === 'object' && typeof (data as Record<string, unknown>).title === 'string'
          ? String((data as Record<string, unknown>).title)
          : fallbackTitle,
      messages,
      excerpt: makeExcerpt(messages),
    },
  ];
}

const TURN_HEADER_RE = /^(?:#{1,4}\s*)?(?:\*\*)?(User|Human|You|المستخدم|التاجر|أنا|Assistant|ChatGPT|Claude|المساعد|الوكيل)(?:\*\*)?\s*:?\s*(.*)$/i;

function parseMarkdownTranscript(rawText: string, fallbackTitle: string): ImportedConversation[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  const lines = trimmed.split(/\r?\n/);
  let title = fallbackTitle;
  const firstHeading = lines[0]?.match(/^#\s+(.+)$/);
  if (firstHeading?.[1]) title = firstHeading[1].trim();

  const messages: ImportedMessage[] = [];
  let currentRole: 'user' | 'assistant' | null = null;
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (currentRole && body) messages.push({ role: currentRole, content: body });
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(TURN_HEADER_RE);
    if (match) {
      flush();
      const speaker = match[1].toLowerCase();
      currentRole = ['user', 'human', 'you', 'المستخدم', 'التاجر', 'أنا'].includes(speaker) ? 'user' : 'assistant';
      if (match[2]?.trim()) buffer.push(match[2].trim());
    } else if (currentRole) {
      buffer.push(line);
    }
  }
  flush();

  if (messages.length === 0) {
    messages.push({ role: 'user', content: trimmed });
  }

  return [
    {
      id: 'md-0',
      source: 'markdown',
      title,
      messages,
      excerpt: makeExcerpt(messages),
    },
  ];
}

/** Auto-detects ChatGPT JSON, Claude JSON, generic JSON messages, or Markdown/TXT transcripts. */
export function parseImportedSessions(rawContent: string, fileName?: string): ImportedConversation[] {
  const fallbackTitle = (fileName || 'محادثة مستوردة').replace(/\.(json|md|txt)$/i, '');
  const trimmed = rawContent.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const chatgpt = parseChatGptExport(arr);
      if (chatgpt.length > 0) return chatgpt;
      const claude = parseClaudeExport(arr);
      if (claude.length > 0) return claude;
      const generic = parseGenericJsonMessages(parsed, fallbackTitle);
      if (generic.length > 0) return generic;
    } catch {
      // Fall through to Markdown/text parser.
    }
  }

  return parseMarkdownTranscript(trimmed, fallbackTitle);
}

/** Builds a clean, bounded continuation prompt so any MaxP agent picks up seamlessly. */
export function buildContinuationPrompt(conv: ImportedConversation, note = '', maxChars = 9500): string {
  const lines: string[] = [
    `[استكمال محادثة مستوردة — "${conv.title}" (${conv.messages.length} رسالة)]`,
    'استوعب سياق المحادثة السابقة التالية ثم أكمل العمل معي مباشرة بناءً على بيانات شركتي:',
    '',
  ];
  const recent = conv.messages.slice(-18);
  let used = lines.join('\n').length;
  for (const msg of recent) {
    const label = msg.role === 'user' ? 'المستخدم' : 'المساعد السابق';
    const body = msg.content.length > 900 ? `${msg.content.slice(0, 900).trimEnd()}…` : msg.content;
    const entry = `${label}: ${body}`;
    if (used + entry.length + 2 > maxChars - 300) break;
    lines.push(entry);
    used += entry.length + 2;
  }
  lines.push('');
  lines.push(
    note.trim()
      ? `طلبي الآن لاستكمال المحادثة: ${note.trim()}`
      : 'لخّص سريعًا أين توقفنا واقترح الخطوة العملية التالية لتنفيذها الآن.',
  );
  return lines.join('\n');
}
