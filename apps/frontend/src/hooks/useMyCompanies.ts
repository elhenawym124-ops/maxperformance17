import { useMemo } from 'react';
import { useAuth } from './useAuthSimple';

export interface MyCompany {
  id: string;
  name: string;
}

/**
 * Every company the user works in, for screens that show them together. Empty for someone with one:
 * there is nothing to tell apart. The list keeps its identity while the companies stay the same.
 */
export function useMyCompanies(): { companies: MyCompany[]; openId: string | null } {
  const { user } = useAuth();
  const openId = user?.companyId ?? null;
  const mine = (user?.companies ?? []).filter((company) => company.isActive !== false).map(({ id, name }): MyCompany => ({ id, name }));
  // A platform admin can be in a company they are not a member of.
  if (openId && !mine.some(({ id }) => id === openId)) mine.push({ id: openId, name: user?.company?.name ?? '' });
  const key = mine.length > 1 ? JSON.stringify(mine) : '';
  const companies = useMemo<MyCompany[]>(() => (key ? JSON.parse(key) : []), [key]);
  return { companies, openId };
}
