import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Search, User, UserX } from 'lucide-react';
import { apiClient } from '@/services/apiClient';
import { inCompany } from '../../utils/companyInbox';
import type { UnifiedConversation } from '../../types/unifiedInboxTypes';
import { Avatar, usePopoverDismiss } from './panelHelpers';

interface TeamMemberOption {
  id: string;
  name: string;
  email: string;
}

interface CompanyUsersResponse {
  success: boolean;
  data?: any[];
}

interface AssignMenuProps {
  assignee: UnifiedConversation['assignedTo'];
  onAssign: (userId: string | null, name?: string | null) => void;
  disabled?: boolean;
  /** Whose team to choose from; the menu is keyed by it. */
  companyId?: string;
}

export const AssignMenu: React.FC<AssignMenuProps> = ({
  assignee,
  onAssign,
  disabled = false,
  companyId,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<TeamMemberOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const fetchedRef = useRef(false);
  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  usePopoverDismiss(open, close, rootRef);

  useEffect(() => {
    if (!open || fetchedRef.current) return undefined;
    fetchedRef.current = true;
    let cancelled = false;
    setLoading(true);
    apiClient
      .get<CompanyUsersResponse>('/tasks/company-users', inCompany(companyId))
      .then((response) => {
        if (cancelled) return;
        const rows = response.data?.success ? response.data.data ?? [] : [];
        const mapped = rows
          .map((user: any) => {
            const id = user?.id != null ? String(user.id) : '';
            const firstName =
              typeof user?.firstName === 'string' ? user.firstName : '';
            const lastName =
              typeof user?.lastName === 'string' ? user.lastName : '';
            const email = typeof user?.email === 'string' ? user.email : '';
            const name = `${firstName} ${lastName}`.trim() || email;
            return { id, name, email };
          })
          .filter((member: TeamMemberOption) => Boolean(member.id));
        setMembers(mapped);
      })
      .catch(() => {
        if (!cancelled) setMembers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId, open]);

  const visibleMembers = useMemo(() => {
    if (!members) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return members;
    return members.filter(
      (member) =>
        member.name.toLowerCase().includes(needle) ||
        member.email.toLowerCase().includes(needle),
    );
  }, [members, query]);

  const assignLabel = assignee
    ? `${t('unifiedInbox.assignedTo')} · ${assignee.name}`
    : t('unifiedInbox.unassigned');

  return (
    <div className="mp-assign" ref={rootRef}>
      <button
        type="button"
        className="mp-panel-chip mp-assign-chip"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('unifiedInbox.assign')}
        title={t('unifiedInbox.assign')}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {assignee ? (
          <Avatar
            className="mp-assign-chip-avatar"
            name={assignee.name}
            src={assignee.avatar}
          />
        ) : (
          <User size={12} aria-hidden="true" />
        )}
        <span className="mp-assign-chip-label">{assignLabel}</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>

      {open ? (
        <div
          className="mp-popover mp-assign-menu"
          role="dialog"
          aria-label={t('unifiedInbox.assign')}
        >
          <div className="mp-assign-search-wrap">
            <Search
              size={13}
              className="mp-assign-search-icon"
              aria-hidden="true"
            />
            <input
              className="mp-assign-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('unifiedInbox.searchUsers')}
              aria-label={t('unifiedInbox.searchUsers')}
              autoFocus
            />
          </div>

          <div className="mp-assign-list">
            <button
              type="button"
              className="mp-assign-item"
              data-active={!assignee}
              onClick={() => {
                onAssign(null, null);
                close();
              }}
            >
              <span className="mp-assign-unassign-icon">
                <UserX size={13} aria-hidden="true" />
              </span>
              <span className="mp-assign-name">
                {t('unifiedInbox.unassigned')}
              </span>
              {!assignee ? <Check size={13} aria-hidden="true" /> : null}
            </button>
            <div className="mp-assign-sep" />

            {loading ? (
              <p className="mp-assign-empty">{t('unifiedInbox.loading')}</p>
            ) : null}

            {!loading && visibleMembers.length === 0 ? (
              <p className="mp-assign-empty">
                {t('unifiedInbox.noSearchResults')}
              </p>
            ) : null}

            {!loading
              ? visibleMembers.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    className="mp-assign-item"
                    data-active={assignee?.id === member.id}
                    onClick={() => {
                      onAssign(member.id, member.name);
                      close();
                    }}
                  >
                    <Avatar
                      className="mp-assign-item-avatar"
                      name={member.name}
                      src={null}
                    />
                    <span className="mp-assign-item-body">
                      <span className="mp-assign-name">{member.name}</span>
                      {member.email && member.email !== member.name ? (
                        <span className="mp-assign-email" dir="ltr">
                          {member.email}
                        </span>
                      ) : null}
                    </span>
                    {assignee?.id === member.id ? (
                      <Check size={13} aria-hidden="true" />
                    ) : null}
                  </button>
                ))
              : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default AssignMenu;
