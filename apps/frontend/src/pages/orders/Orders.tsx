import React, { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuthSimple";
import { useWorkCompanies, type WorkCompanies } from "../../hooks/useWorkCompanies";
import { OrdersToolbarSection } from "./components/OrdersToolbarSection";
import { OrdersTableSection } from "./components/OrdersTableSection";
import { OrdersModalsContainer } from "./components/OrdersModalsContainer";
import { OrderStatusAlertBell } from "./components/OrderStatusAlertBell";
import { PolarisOrdersView } from "./PolarisOrdersView";
import { useOrdersPageController } from "./hooks/useOrdersPageController";
import { isRestrictedMultiCompanyRole } from "./utils/orderCompanyAccess";

/* eslint-disable react-refresh/only-export-components */
export * from "./ordersCompat";

const Orders: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const rawWork = useWorkCompanies();
  const restricted = isRestrictedMultiCompanyRole(user?.role);
  const work = useMemo<WorkCompanies>(
    () => (restricted ? { ...rawWork, mine: [], shown: [], feed: null } : rawWork),
    [rawWork, restricted],
  );
  const urlLayout = searchParams.get("layout");
  const sessionLayout =
    typeof window !== "undefined"
      ? sessionStorage.getItem("maxp_session_layout")
      : null;
  const isPolaris = urlLayout !== "legacy" && sessionLayout !== "legacy";

  const { toolbarSectionProps, tableSectionProps, modalsContainerProps } =
    useOrdersPageController(work);

  if (isPolaris) {
    return (
      <PolarisOrdersView
        work={work}
        toolbarSectionProps={toolbarSectionProps}
        tableSectionProps={tableSectionProps}
        modalsContainerProps={modalsContainerProps}
      />
    );
  }

  return (
    <div
      data-orders-page="true"
      className="orders-page-root flex-1 h-full min-h-0 overflow-y-auto bg-muted/60 px-2 py-2 sm:px-3 sm:py-2.5"
    >
      <div className="w-full max-w-none">
        <div className="flex justify-end mb-2">
          <OrderStatusAlertBell work={work} />
        </div>
        <OrdersToolbarSection {...toolbarSectionProps} />
        <OrdersTableSection {...tableSectionProps} />
      </div>

      <OrdersModalsContainer {...modalsContainerProps} />
    </div>
  );
};

export default Orders;
