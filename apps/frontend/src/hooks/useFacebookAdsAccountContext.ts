import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  facebookAdsService,
  FacebookAdAccount,
} from "../services/facebookAdsService";
import { useAuth } from "./useAuthSimple";

/** Before the choice was kept per company. Safe to read only for someone who has one. */
const SHARED_STORAGE_KEY = "facebookAds.selectedAdAccountId";

function getAccountSelectionId(account: FacebookAdAccount): string {
  return account.account_id || account.id;
}

function findAccount(
  accounts: FacebookAdAccount[],
  accountId?: string | null,
): FacebookAdAccount | undefined {
  if (!accountId) {
    return undefined;
  }

  const normalized = accountId.startsWith("act_")
    ? accountId.slice(4)
    : accountId;

  return accounts.find((account) => {
    const accountSelectionId = getAccountSelectionId(account);
    const normalizedSelectionId = accountSelectionId.startsWith("act_")
      ? accountSelectionId.slice(4)
      : accountSelectionId;
    return (
      account.id === accountId ||
      account.id === normalized ||
      accountSelectionId === accountId ||
      accountSelectionId === normalized ||
      normalizedSelectionId === normalized ||
      `act_${normalizedSelectionId}` === accountId
    );
  });
}

export function useFacebookAdsAccountContext() {
  const { user } = useAuth();
  const storageKey = `${SHARED_STORAGE_KEY}:${user?.companyId ?? ""}`;
  const hasOneCompany = (user?.companies?.length ?? 0) <= 1;
  const companyName = user?.company?.name?.trim().toLowerCase();
  const [searchParams, setSearchParams] = useSearchParams();
  const [adAccounts, setAdAccounts] = useState<FacebookAdAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestedAdAccountId = searchParams.get("adAccountId");
  const initialRequestedAdAccountId = useRef(requestedAdAccountId);

  const loadAdAccounts = async () => {
    try {
      setLoading(true);
      setError(null);
      const accounts = await facebookAdsService.getAdAccounts();
      setAdAccounts(accounts);
    } catch (loadError: any) {
      console.error("Error loading Facebook ad accounts:", loadError);
      const rawError = loadError?.response?.data?.error;
      setError(
        typeof rawError === "string"
          ? rawError
          : rawError?.message ||
              "فشل في تحميل الحسابات الإعلانية من Meta",
      );
      setAdAccounts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdAccounts();
  }, []);

  const selectedAdAccountId = useMemo(() => {
    if (loading) {
      return requestedAdAccountId || "";
    }

    const queryAccount = findAccount(adAccounts, requestedAdAccountId);
    if (queryAccount) {
      return getAccountSelectionId(queryAccount);
    }

    const storedAccountId =
      window.localStorage.getItem(storageKey) ??
      (hasOneCompany ? window.localStorage.getItem(SHARED_STORAGE_KEY) : null);
    const storedAccount = findAccount(adAccounts, storedAccountId);
    if (storedAccount) {
      return getAccountSelectionId(storedAccount);
    }

    // Connecting a login marks all its accounts active, so the one named after the company goes first.
    const activeAccounts = adAccounts.filter((account) => account.isActive);
    const ownAccount = (activeAccounts.length ? activeAccounts : adAccounts).find(
      (account) => companyName && account.name?.trim().toLowerCase() === companyName,
    );
    const activeAccount = ownAccount || activeAccounts[0];
    if (activeAccount) {
      return getAccountSelectionId(activeAccount);
    }

    // 1. Any active usable Meta account (status 1 with usable billing)
    const liveMetaAccount = adAccounts.find(
      (account) =>
        (account.account_status === 1 || Number(account.account_status) === 1) &&
        account.billingHealth?.isAccountUsable !== false,
    );
    if (liveMetaAccount) {
      return getAccountSelectionId(liveMetaAccount);
    }

    // 2. Any account with status 1
    const statusOneAccount = adAccounts.find(
      (account) =>
        account.account_status === 1 || Number(account.account_status) === 1,
    );
    if (statusOneAccount) {
      return getAccountSelectionId(statusOneAccount);
    }

    // 3. Default to first available account so user never sees an empty screen
    return adAccounts.length > 0 ? getAccountSelectionId(adAccounts[0]) : "";
  }, [adAccounts, companyName, hasOneCompany, loading, requestedAdAccountId, storageKey]);

  const selectedAdAccount = useMemo(
    () => findAccount(adAccounts, selectedAdAccountId) || null,
    [adAccounts, selectedAdAccountId],
  );

  const requestedAdAccountMissing = useMemo(
    () =>
      Boolean(initialRequestedAdAccountId.current) &&
      !loading &&
      !error &&
      !findAccount(adAccounts, initialRequestedAdAccountId.current),
    [adAccounts, error, loading],
  );

  useEffect(() => {
    if (!selectedAdAccountId || loading) {
      return;
    }

    window.localStorage.setItem(storageKey, selectedAdAccountId);

    if (requestedAdAccountId === selectedAdAccountId) {
      return;
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("adAccountId", selectedAdAccountId);
    setSearchParams(nextParams, { replace: true });
  }, [
    loading,
    requestedAdAccountId,
    searchParams,
    selectedAdAccountId,
    setSearchParams,
    storageKey,
  ]);

  const setSelectedAdAccountId = (accountId: string) => {
    const nextParams = new URLSearchParams(searchParams);

    if (accountId) {
      window.localStorage.setItem(storageKey, accountId);
      nextParams.set("adAccountId", accountId);
    } else {
      window.localStorage.removeItem(storageKey);
      nextParams.delete("adAccountId");
    }

    setSearchParams(nextParams);
  };

  return {
    adAccounts,
    selectedAdAccount,
    selectedAdAccountId,
    requestedAdAccountMissing,
    hasMultipleAdAccounts: adAccounts.length > 1,
    requiresAdAccountSelection: !loading && !selectedAdAccountId,
    loading,
    error,
    refreshAdAccounts: loadAdAccounts,
    setSelectedAdAccountId,
  };
}

export type FacebookAdsAccountContext = ReturnType<
  typeof useFacebookAdsAccountContext
>;
