import React from 'react';
import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ApprovalCase } from './cases';

export interface CompanyFilterProps {
  cases: ApprovalCase[];
  /** Empty for all of them. */
  value: string;
  onChange: (companyId: string) => void;
}

/** Narrows the list to one company; only there when it holds requests of several. */
export const CompanyFilter: React.FC<CompanyFilterProps> = ({ cases, value, onChange }) => {
  const companies = [...new Map(cases.map((item) => [item.companyId ?? '', item.companyName ?? ''])).entries()];
  if (companies.length < 2) return null;
  const options: Array<[string, string, number]> = [
    ['', 'كل الشركات', cases.length],
    ...companies.map(([id, name]): [string, string, number] => [id, name, cases.filter((item) => item.companyId === id).length]),
  ];
  const [, current] = options.find(([id]) => id === value) ?? options[0];

  return (
    <DropdownMenu dir="rtl">
      <DropdownMenuTrigger
        aria-label={`الشركة: ${current}`}
        className="app-no-drag ms-auto flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-2.5 text-sm text-foreground outline-none transition-[background-color,transform] cursor-pointer hover:bg-petrol-tint active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-petrol-tint"
      >
        <span className="truncate">{current}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60vh] w-56">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map(([id, name, count]) => (
            <DropdownMenuRadioItem key={id} value={id}>
              <span className="min-w-0 flex-1 truncate text-start">{name}</span>
              <span className="tabular-nums text-muted-foreground">{count}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
