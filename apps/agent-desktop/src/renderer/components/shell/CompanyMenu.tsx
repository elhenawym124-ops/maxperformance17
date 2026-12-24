import React from 'react';
import { ChevronsUpDown } from 'lucide-react';
import type { CompanyOption } from '@shared/contract';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/cn';
import { resolveLogoUrl } from '@/lib/agentPresentation';
import { CompanyMark } from './CompanyMark';

export interface CompanyMenuProps {
  name: string;
  logo: string | null;
  serverUrl: string;
  /** Every company this user works in; the menu opens only when there is another one. */
  companies: CompanyOption[];
  currentId: string;
  collapsed: boolean;
  onSwitch: (companyId: string) => void;
}

/** The company everything on screen belongs to, and the way to another one. */
export const CompanyMenu: React.FC<CompanyMenuProps> = ({ name, logo, serverUrl, companies, currentId, collapsed, onSwitch }) => {
  const identity = (
    <>
      <CompanyMark name={name} logo={resolveLogoUrl(logo, serverUrl)} className="size-7" />
      {!collapsed && (
        <span className="min-w-0 flex-1 truncate text-start text-sm font-semibold text-foreground" title={name}>
          {name}
        </span>
      )}
    </>
  );
  if (companies.length < 2) return collapsed ? null : <div className="flex min-w-0 flex-1 items-center gap-2.5">{identity}</div>;

  return (
    <DropdownMenu dir="rtl">
      <DropdownMenuTrigger
        aria-label={`تبديل الشركة، الحالية: ${name}`}
        title={collapsed ? name : undefined}
        className={cn(
          'app-no-drag flex h-9 min-w-0 items-center gap-2.5 rounded-lg outline-none transition-[background-color,transform] cursor-pointer hover:bg-petrol-tint active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-petrol-tint',
          collapsed ? 'w-full justify-center' : '-ms-1.5 flex-1 px-1.5',
        )}
      >
        {identity}
        {!collapsed && <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[60vh] w-60">
        <DropdownMenuRadioGroup value={currentId} onValueChange={onSwitch}>
          {companies.map((company) => (
            <DropdownMenuRadioItem key={company.id} value={company.id}>
              <CompanyMark name={company.name} logo={resolveLogoUrl(company.logo, serverUrl)} className="size-6" />
              <span className="min-w-0 flex-1 truncate text-start">{company.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
