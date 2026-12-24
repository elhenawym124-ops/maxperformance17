import React from 'react';
import { cn } from '@/lib/cn';

export interface StatusBarProps {
  online: boolean;
  /** Whether the server answered the last request. */
  serverUp: boolean;
  pendingApprovals: number;
  version: string;
  serverUrl: string;
}

/** Hairline footer: connection, approvals waiting, server and version (numbers in mono). */
export const StatusBar: React.FC<StatusBarProps> = ({ online, serverUp, pendingApprovals, version, serverUrl }) => {
  let host = serverUrl;
  try {
    host = new URL(serverUrl).host;
  } catch {
    host = serverUrl;
  }

  return (
    <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-border/70 bg-surface px-3 text-[10px] text-muted-foreground select-none">
      <span className="inline-flex items-center gap-1.5">
        <span className={cn('size-1.5 rounded-full', online && serverUp ? 'bg-success' : 'bg-destructive')} aria-hidden="true" />
        {!online ? 'غير متصل بالإنترنت' : serverUp ? 'متصل' : 'الخادم لا يستجيب'}
      </span>
      {pendingApprovals > 0 && (
        <span className="tabular-nums text-warning">{pendingApprovals} بانتظار موافقتك</span>
      )}
      <span className="ms-auto truncate font-mono tabular-nums" dir="ltr">
        {host}
      </span>
      <span className="font-mono tabular-nums">v{version}</span>
    </footer>
  );
};
