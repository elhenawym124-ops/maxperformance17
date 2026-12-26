import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useMyCompanies, type MyCompany } from "../../../hooks/useMyCompanies";
import { apiClient } from "../../../services/apiClient";
import { toRows, type AdsAccount, type AdsAccountRow, type AdsPeriod } from "./adsAccounts";

interface Overview {
  data?: { connected: boolean; accounts: AdsAccount[] };
}

/** The ad accounts of every company the user works in. Each is asked on its own, so the server applies their role there. */
export function useCompaniesAds(period: AdsPeriod) {
  const { user } = useAuth();
  const { companies } = useMyCompanies();
  const openId = user?.companyId ?? "";
  const openName = user?.company?.name ?? "";
  const [rows, setRows] = useState<AdsAccountRow[]>([]);
  const [missing, setMissing] = useState<MyCompany[]>([]);
  const [unconnected, setUnconnected] = useState<MyCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const round = useRef(0);

  const load = useCallback(
    async (refresh = false) => {
      round.current += 1;
      const asked = round.current;
      setLoading(true);
      const all = companies.length ? companies : [{ id: openId, name: openName }];
      const answers = await Promise.all(
        all.map(async (company) => {
          try {
            const res = await apiClient.get<Overview>("/facebook-ads/overview", {
              params: { period, ...(refresh && { refresh: true }) },
              timeout: 90_000,
              _skipErrorToast: true,
              ...(companies.length && { _companyId: company.id }),
            });
            return { company, accounts: res.data?.data?.accounts ?? [], status: 200 };
          } catch (error) {
            const status = (error as { response?: { status?: number } }).response?.status ?? 0;
            return { company, accounts: [], status };
          }
        }),
      );
      if (asked !== round.current) return;
      setRows(toRows(answers, period));
      // Refused in a company: its ads are not theirs to see, so nothing is missing.
      setMissing(answers.filter(({ status }) => status !== 200 && status !== 403).map(({ company }) => company));
      setUnconnected(answers.filter(({ status, accounts }) => status === 200 && !accounts.length).map(({ company }) => company));
      setLoading(false);
    },
    [companies, openId, openName, period],
  );

  useEffect(() => {
    void load();
  }, [load]);

  return { rows, missing, unconnected, loading, refresh: () => load(true) };
}
