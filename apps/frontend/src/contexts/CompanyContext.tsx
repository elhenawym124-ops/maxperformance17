import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
  useCallback,
} from "react";
import { useAuth } from "../hooks/useAuthSimple";
import { apiClient } from "../services/apiClient";

const REQUEST_TIMEOUT_MS = 12_000;
/** Nothing asks for the company again later, so a lost request gets two more tries. */
const RETRY_DELAYS_MS = [2_000, 6_000];

interface Company {
  id: string;
  name: string;
  email: string;
  currency: string;
  isActive: boolean;
  settings?: any;
  trialModeEnabled?: boolean;
  trialStartedAt?: string | null;
  trialEndsAt?: string | null;
  trialDaysRemaining?: number | null;
}

type CompanyAnswer = { success?: boolean; data: Company; message?: string };

interface CompanyContextType {
  company: Company | null;
  companyId: string | null;
  isCompanyLoading: boolean;
  companyError: string | null;
  refreshCompany: (bypassCache?: boolean) => Promise<void>;

  // Helper functions for company-specific operations
  isOwnCompany: (companyId: string) => boolean;
  canAccessCompany: (companyId: string) => boolean;
  getCompanyFilter: () => { companyId: string } | {};
}

export const CompanyContext = createContext<CompanyContextType | undefined>(undefined);

export const CompanyProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { user, isAuthenticated } = useAuth();
  const [company, setCompany] = useState<Company | null>(() => {
    return (user?.company as Company) || null;
  });
  const [isCompanyLoading, setIsCompanyLoading] = useState(false);
  const [companyError, setCompanyError] = useState<string | null>(null);

  const companyId = user?.companyId || null;
  // Only the newest call may write: a late answer can belong to the company that was open before.
  const latestCall = useRef(0);

  // Fetch company data
  const fetchCompany = useCallback(async (bypassCache = false) => {
    const call = ++latestCall.current;
    // حساب بلا توكن فعلي (صفحة دخول عامة) — كان يرسل طلبًا ويرجع 401 في الكونسول
    const hasToken =
      typeof window !== "undefined" &&
      Boolean(
        localStorage.getItem("token") || localStorage.getItem("accessToken"),
      );
    if (!isAuthenticated || !companyId || !hasToken) {
      setCompany(null);
      setCompanyError(null);
      setIsCompanyLoading(false);
      return;
    }

    try {
      setIsCompanyLoading(true);
      setCompanyError(null);

      const requestConfig = {
        ...(bypassCache ? { params: { _ts: Date.now() } } : {}),
        timeout: REQUEST_TIMEOUT_MS,
        _skipErrorToast: true,
      };

      let response: { data: CompanyAnswer } | undefined;
      for (let attempt = 0; !response; attempt += 1) {
        try {
          response = await apiClient.get<CompanyAnswer>("companies/current", requestConfig);
        } catch (error) {
          const failure = error as { status?: number; response?: { status: number } } | null;
          const isTemporary = (failure?.response?.status ?? failure?.status ?? 500) >= 500;
          const delay = RETRY_DELAYS_MS[attempt];
          if (!isTemporary || delay === undefined) throw error;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
        if (call !== latestCall.current) return;
      }

      if (response.data && response.data.success) {
        const next = response.data.data;
        setCompany((prev) => {
          if (prev && JSON.stringify(prev) === JSON.stringify(next)) {
            return prev;
          }
          return next;
        });
      } else {
        throw new Error(response.data?.message || "فشل في تحميل بيانات الشركة");
      }
    } catch (error: any) {
      if (call !== latestCall.current) return;
      console.error("Error fetching company:", error);
      setCompanyError(error.message || "فشل في تحميل بيانات الشركة");
    } finally {
      if (call === latestCall.current) setIsCompanyLoading(false);
    }
  }, [companyId, isAuthenticated]);

  // Load company data when user changes
  useEffect(() => {
    void fetchCompany();
  }, [fetchCompany]);

  // Listen for company switch events
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "companySwitchTimestamp") {
        void fetchCompany(true);
      }
    };

    const handleCompanySwitched = () => {
      void fetchCompany(true);
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("company:switched", handleCompanySwitched);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("company:switched", handleCompanySwitched);
    };
  }, [fetchCompany]);

  // Helper functions
  const isOwnCompany = (targetCompanyId: string): boolean => {
    return companyId === targetCompanyId;
  };

  const canAccessCompany = (targetCompanyId: string): boolean => {
    // Super admin can access all companies
    if (user?.role === "SUPER_ADMIN") {
      return true;
    }

    // Regular users can only access their own company
    return isOwnCompany(targetCompanyId);
  };

  const getCompanyFilter = () => {
    // Super admin gets no filter (can see all)
    if (user?.role === "SUPER_ADMIN") {
      return {};
    }

    // Regular users get company filter
    return companyId ? { companyId } : {};
  };

  const refreshCompany = async (bypassCache = false) => {
    await fetchCompany(bypassCache);
  };

  const value: CompanyContextType = {
    company,
    companyId,
    isCompanyLoading,
    companyError,
    refreshCompany,
    isOwnCompany,
    canAccessCompany,
    getCompanyFilter,
  };

  return (
    <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>
  );
};

export const useCompany = (): CompanyContextType => {
  const context = useContext(CompanyContext);
  if (!context) {
    throw new Error("useCompany must be used within a CompanyProvider");
  }
  return context;
};

// HOC for company-protected components
export const withCompanyProtection = <P extends object>(
  Component: React.ComponentType<P>,
) => {
  return (props: P) => {
    const { company, isCompanyLoading, companyError } = useCompany();

    if (isCompanyLoading) {
      return (
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">جاري تحميل بيانات الشركة...</p>
          </div>
        </div>
      );
    }

    if (companyError) {
      return (
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="bg-red-50 border border-red-200 rounded-lg p-6 max-w-md">
              <h3 className="text-red-800 font-semibold mb-2">
                ❌ خطأ في تحميل الشركة
              </h3>
              <p className="text-red-700 mb-4">{companyError}</p>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
              >
                إعادة المحاولة
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!company) {
      return (
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 max-w-md">
              <h3 className="text-yellow-800 font-semibold mb-2">
                ⚠️ لا توجد شركة
              </h3>
              <p className="text-yellow-700 mb-4">
                لم يتم العثور على بيانات الشركة
              </p>
            </div>
          </div>
        </div>
      );
    }

    return <Component {...props} />;
  };
};

export default CompanyContext;
