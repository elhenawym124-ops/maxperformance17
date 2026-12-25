/** RETURNED and DELAYED are older names of RETURNED_AT_COMPANY and POSTPONED, still on older parcels */
const RETURN_STATUSES = ['RETURNED', 'RETURNED_AT_COMPANY', 'RETURNED_RECEIVED'];

export const isReturned = (status: string): boolean => RETURN_STATUSES.includes(status);

/** Finished without a delivery: returned, failed or cancelled */
export const isUndelivered = (status: string): boolean =>
  isReturned(status) || status === 'FAILED' || status === 'CANCELLED';

export const parcelStatusText = (status: string): string => {
  if (isReturned(status)) return 'مرتجع';
  switch (status) {
    case 'DELIVERED':
      return 'تم التسليم';
    case 'POSTPONED':
    case 'DELAYED':
      return 'مؤجل';
    case 'FAILED':
      return 'تعذر التسليم';
    case 'CANCELLED':
      return 'ملغي';
    default:
      return 'في الطريق';
  }
};
