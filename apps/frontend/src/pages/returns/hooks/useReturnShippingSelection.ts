import { useState, useEffect, useCallback } from 'react';
import {
  type ReturnRequest,
  returnService,
  type ReturnType,
  type ReturnShippingCompany,
} from '../../../services/returnService';

const isSelectableReturnType = (rt: ReturnType, keepTypeId?: string): boolean =>
  rt.isActive !== false &&
  (rt.code !== 'EXCHANGE' || Boolean(keepTypeId) && rt.id === keepTypeId);

const collectActiveReturnTypes = (
  companies: ReturnShippingCompany[],
  keepTypeId?: string
): ReturnType[] =>
  companies
    .flatMap((c) => c.returnTypes || [])
    .filter((rt) => isSelectableReturnType(rt, keepTypeId));

export const useReturnShippingSelection = (
  request: ReturnRequest,
  setShippingReturnCost: (val: string) => void
) => {
  const [shippingCompanies, setShippingCompanies] = useState<ReturnShippingCompany[]>([]);
  const [returnTypes, setReturnTypes] = useState<ReturnType[]>([]);
  const [shippingCompanyId, setShippingCompanyId] = useState(request.shippingCompanyId || '');
  const [returnTypeId, setReturnTypeId] = useState(request.returnTypeId || '');

  const getSuggestedCost = useCallback(
    (type: ReturnType | undefined): number => {
      if (!type) return 0;
      if (type.costModel === 'FIXED' && type.fixedAmount != null) {
        const fixed = Number(type.fixedAmount);
        return isNaN(fixed) ? 0 : fixed;
      }
      if (type.costModel === 'NONE') {
        return 0;
      }
      if (type.costModel === 'FULL') {
        const orderData = request.order as Record<string, unknown> | undefined;
        const rawCost = orderData?.shippingCost ?? orderData?.shipping ?? 0;
        const parsed = Number(rawCost);
        return isNaN(parsed) ? 0 : parsed;
      }
      return 0;
    },
    [request.order]
  );

  const applyReturnTypeCost = useCallback(
    (type: ReturnType | undefined) => {
      if (!type) return;
      const cost = getSuggestedCost(type);
      setShippingReturnCost(String(cost));
    },
    [getSuggestedCost, setShippingReturnCost]
  );

  useEffect(() => {
    returnService
      .getReturnShippingCompanies({ activeOnly: true })
      .then((res) => {
        const companies: ReturnShippingCompany[] = res.data?.data || [];
        const activeCompanies = companies.filter((c) => c.isActive !== false);
        setShippingCompanies(activeCompanies);

        let resolvedCompanyId = request.shippingCompanyId || '';
        if (!resolvedCompanyId) {
          if (activeCompanies.length === 1) {
            resolvedCompanyId = activeCompanies[0].id;
          } else {
            const orderData = request.order as Record<string, unknown> | undefined;
            if (request.order?.turboTrackingNumber || orderData?.turboShipmentId) {
              const turbo = activeCompanies.find(
                (c) =>
                  c.slug?.toLowerCase() === 'turbo' ||
                  c.providerKey?.toUpperCase() === 'TURBO' ||
                  c.name?.toLowerCase().includes('turbo')
              );
              if (turbo) {
                resolvedCompanyId = turbo.id;
              }
            }
          }
        }

        const allActiveTypes = collectActiveReturnTypes(activeCompanies, request.returnTypeId);

        if (resolvedCompanyId) {
          setShippingCompanyId(resolvedCompanyId);
          const company = activeCompanies.find((c) => c.id === resolvedCompanyId);
          const companyTypes = (company?.returnTypes || []).filter((rt) =>
            isSelectableReturnType(rt, request.returnTypeId)
          );
          // Carriers with no configured types (e.g. Mega) or a stored type from another
          // carrier must still render the current selection instead of a blank select.
          const storedType = request.returnTypeId
            ? allActiveTypes.find((rt) => rt.id === request.returnTypeId)
            : undefined;
          const activeTypes =
            companyTypes.length > 0
              ? storedType && !companyTypes.some((rt) => rt.id === storedType.id)
                ? [...companyTypes, storedType]
                : companyTypes
              : allActiveTypes;
          setReturnTypes(activeTypes);

          if (
            request.returnTypeId &&
            (request.shippingReturnCost === undefined ||
              request.shippingReturnCost === null ||
              String(request.shippingReturnCost) === '')
          ) {
            const matchedType =
              activeTypes.find((rt) => rt.id === request.returnTypeId) ||
              allActiveTypes.find((rt) => rt.id === request.returnTypeId);
            if (matchedType) {
              applyReturnTypeCost(matchedType);
            }
          }
        } else {
          setReturnTypes(allActiveTypes);

          if (
            request.returnTypeId &&
            (request.shippingReturnCost === undefined ||
              request.shippingReturnCost === null ||
              String(request.shippingReturnCost) === '')
          ) {
            const matchedType = allActiveTypes.find(
              (rt) => rt.id === request.returnTypeId
            );
            if (matchedType) {
              applyReturnTypeCost(matchedType);
            }
          }
        }
      })
      .catch(() => {});
  }, [applyReturnTypeCost, request.order, request.returnTypeId, request.shippingCompanyId, request.shippingReturnCost]);

  const handleShippingCompanyChange = (value: string) => {
    setShippingCompanyId(value);
    setReturnTypeId('');
    const allActiveTypes = collectActiveReturnTypes(shippingCompanies);
    if (!value) {
      setReturnTypes(allActiveTypes);
      return;
    }
    const company = shippingCompanies.find((c) => c.id === value);
    const companyTypes = (company?.returnTypes || []).filter((rt) =>
      isSelectableReturnType(rt)
    );
    setReturnTypes(companyTypes.length > 0 ? companyTypes : allActiveTypes);
  };

  const handleReturnTypeChange = (value: string) => {
    setReturnTypeId(value);
    if (!value) {
      setShippingReturnCost('');
      return;
    }
    const type =
      returnTypes.find((rt) => rt.id === value) ||
      shippingCompanies
        .flatMap((c) => c.returnTypes || [])
        .find((rt) => rt.id === value);

    if (type) {
      if (type.shippingCompanyId && !shippingCompanyId) {
        setShippingCompanyId(type.shippingCompanyId);
      }
      applyReturnTypeCost(type);
    }
  };

  return {
    shippingCompanies,
    returnTypes,
    shippingCompanyId,
    setShippingCompanyId,
    returnTypeId,
    setReturnTypeId,
    getSuggestedCost,
    handleShippingCompanyChange,
    handleReturnTypeChange,
  };
};
