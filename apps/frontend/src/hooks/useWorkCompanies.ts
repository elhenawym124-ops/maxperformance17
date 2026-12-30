import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useMyCompanies } from './useMyCompanies';
import { openCompanyFeed, type LiveSource } from '../services/companyFeed';

/** One choice for all work pages, so it stays while the person moves between them. */
const SCOPE_KEY = 'unified-inbox:company';
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const readScope = () => localStorage.getItem(SCOPE_KEY) ?? '';

/** Whose work a page shows: every company's, or the one picked. Empty lists for someone who works in one. */
export const useWorkScope = () => {
  const { companies: mine, openId } = useMyCompanies();
  const picked = useSyncExternalStore(subscribe, readScope);
  const scope = mine.some(({ id }) => id === picked) ? picked : '';
  const shown = useMemo(() => (scope ? mine.filter(({ id }) => id === scope) : mine), [mine, scope]);
  const setScope = useCallback((companyId: string) => {
    localStorage.setItem(SCOPE_KEY, companyId);
    listeners.forEach((listener) => listener());
  }, []);
  return { mine, shown, openId, scope, setScope };
};

/** The same with the live events of all their companies. */
export const useWorkCompanies = () => {
  const work = useWorkScope();
  const { mine, openId } = work;
  const [feed, setFeed] = useState<LiveSource | null>(null);

  useEffect(() => {
    if (!mine.length) return undefined;
    const source = openCompanyFeed(mine.map(({ id }) => id).filter((id) => id !== openId));
    setFeed(source);
    return () => {
      setFeed(null);
      source.close();
    };
  }, [mine, openId]);

  return { ...work, feed };
};

export type WorkCompanies = ReturnType<typeof useWorkCompanies>;
