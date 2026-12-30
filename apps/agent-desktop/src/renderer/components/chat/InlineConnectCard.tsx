import React from 'react';
import { Plug, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface MissingConnectionHint {
  target: 'connections' | 'local-servers';
  label: string;
}

const MISSING_PATTERNS: ReadonlyArray<{ re: RegExp; hint: MissingConnectionHint }> = [
  {
    re: /(?:google\s*sheets|شيت|جوجل\s*شيت).*(?:غير\s*مربوط|لم\s*يتم\s*ربط|not\s+connected|connect)/i,
    hint: { target: 'connections', label: 'Google Sheets' },
  },
  {
    re: /(?:google\s*drive|جوجل\s*درايف).*(?:غير\s*مربوط|لم\s*يتم\s*ربط|not\s+connected|connect)/i,
    hint: { target: 'connections', label: 'Google Drive' },
  },
  {
    re: /(?:google\s*calendar|التقويم).*(?:غير\s*مربوط|لم\s*يتم\s*ربط|not\s+connected|connect)/i,
    hint: { target: 'connections', label: 'Google Calendar' },
  },
  {
    re: /(?:gmail|البريد|smtp|إيميل).*(?:غير\s*مربوط|لم\s*يتم\s*ربط|not\s+connected|connect)/i,
    hint: { target: 'connections', label: 'البريد الإلكتروني (Gmail / SMTP)' },
  },
  {
    re: /(?:خادم\s*mcp\s*محلي|local\s*mcp).*(?:غير\s*موجود|لم\s*يتم\s*العثور|غير\s*مفعّل)/i,
    hint: { target: 'local-servers', label: 'خادم MCP محلي' },
  },
];

export function detectMissingConnection(text: string | null | undefined): MissingConnectionHint | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  for (const entry of MISSING_PATTERNS) {
    if (entry.re.test(raw)) return entry.hint;
  }
  return null;
}

export interface InlineConnectCardProps {
  hint: MissingConnectionHint;
  onOpenSettings: (section: 'connections' | 'local-servers') => void;
}

/** Inline action card shown right beneath a reply when the agent needs an unconnected integration. */
export const InlineConnectCard: React.FC<InlineConnectCardProps> = ({ hint, onOpenSettings }) => {
  const Icon = hint.target === 'local-servers' ? Terminal : Plug;
  return (
    <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-border/70 bg-surface-subtle px-3.5 py-2.5 text-[13px]">
      <Icon className="size-4 shrink-0 text-petrol" />
      <span className="min-w-0 flex-1 text-foreground">يتطلب هذا الطلب ربط «{hint.label}»</span>
      <Button size="sm" variant="outline" className="h-7 px-2.5 text-[12px]" onClick={() => onOpenSettings(hint.target)}>
        ربط الآن
      </Button>
    </div>
  );
};
