import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMyCompanies } from '@/hooks/useMyCompanies';
import { openCompanyFeed, type LiveSource } from '@/services/companyFeed';

const SCOPE_KEY = 'unified-inbox:company';

/** Whose conversations the inbox shows: every company's, or the one picked. */
export const useInboxCompanies = () => {
  const { companies: mine, openId } = useMyCompanies();
  const [picked, setPicked] = useState(() => localStorage.getItem(SCOPE_KEY) ?? '');
  const [feed, setFeed] = useState<LiveSource | null>(null);
  const scope = mine.some(({ id }) => id === picked) ? picked : '';
  const shown = useMemo(() => (scope ? mine.filter(({ id }) => id === scope) : mine), [mine, scope]);

  const setScope = useCallback((companyId: string) => {
    setPicked(companyId);
    localStorage.setItem(SCOPE_KEY, companyId);
  }, []);

  useEffect(() => {
    if (!mine.length) return undefined;
    const source = openCompanyFeed(mine.map(({ id }) => id).filter((id) => id !== openId));
    setFeed(source);
    return () => {
      setFeed(null);
      source.close();
    };
  }, [mine, openId]);

  return { mine, shown, openId, scope, setScope, feed };
};
