import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function Empty({
  children,
  icon: Icon,
  action,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center text-xs text-muted">
      {Icon && <Icon size={22} strokeWidth={1.5} className="text-muted/50" />}
      <p>{children}</p>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
