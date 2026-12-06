import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';

export const useBabyShopLink = () => {
  const location = useLocation();
  return useCallback(
    (target: string) =>
      buildStorefrontPath(
        location.pathname,
        target.startsWith('/') ? target : `/${target}`,
        location.search,
      ),
    [location.pathname, location.search],
  );
};
