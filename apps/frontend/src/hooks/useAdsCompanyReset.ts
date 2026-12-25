import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const ADS_HOME = "/advertising/facebook-ads";
/** Pages of one campaign, ad, audience...: the next company does not have it. */
const ITEM_PAGE = /^\/advertising\/facebook-ads\/(campaigns|ads|adsets|catalogs|overlay-campaigns|tests|audiences\/custom)\/(?!create$)/;

/**
 * An ads page names an ad account in its address. One Meta login can serve several companies, so
 * after a switch the next company would open the previous one's account, and publish on it.
 * False while the page starts over in the new company without that address.
 */
export function useAdsCompanyReset(companyId: string | null | undefined): boolean {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [openId, setOpenId] = useState(companyId);
  const page = ITEM_PAGE.test(pathname) ? ADS_HOME : pathname;
  const moved = Boolean(openId && companyId && openId !== companyId) && pathname.startsWith("/advertising/");
  const isLeftover = moved && (page !== pathname || Boolean(search));

  useEffect(() => {
    if (isLeftover) navigate(page, { replace: true });
    else if (companyId) setOpenId(companyId);
  }, [companyId, isLeftover, navigate, page]);

  return !moved;
}
