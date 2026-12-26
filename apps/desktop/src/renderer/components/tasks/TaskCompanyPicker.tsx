import React from 'react';
import { Building2 } from 'lucide-react';

export interface TaskCompanyChoice {
  companies: { id: string; name: string }[];
  /** The company the user signed in to: attendance and activity stay with it. */
  homeId: string;
  /** The company whose tasks are open. */
  currentId: string;
}

/** Whose tasks are on screen. Shown only to someone who works in more than one company. */
export const TaskCompanyPicker: React.FC<{ choice: TaskCompanyChoice; onChoose: (companyId: string) => void }> = ({ choice, onChoose }) => {
  if (choice.companies.length < 2) return null;
  const isAway = choice.currentId !== choice.homeId;
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        paddingInline: 10,
        height: 30,
        borderRadius: 8,
        color: isAway ? 'var(--accent-green)' : 'var(--text-secondary)',
        background: isAway ? 'var(--accent-green-bg)' : 'var(--bg-surface)',
        border: `1px solid ${isAway ? 'var(--accent-green-border)' : 'var(--border-default)'}`,
      }}
    >
      <Building2 size={14} aria-hidden />
      <select
        aria-label="شركة المهام"
        value={choice.currentId}
        onChange={(event) => onChoose(event.target.value)}
        style={{
          maxWidth: 180,
          border: 'none',
          outline: 'none',
          background: 'transparent',
          color: 'inherit',
          font: 'inherit',
          fontSize: 12.5,
          fontWeight: 600,
          cursor: 'pointer',
          textOverflow: 'ellipsis',
        }}
      >
        {choice.companies.map((company) => (
          <option key={company.id} value={company.id} style={{ color: 'var(--text-primary)', background: 'var(--bg-surface)' }}>
            {company.name}
          </option>
        ))}
      </select>
    </label>
  );
};
