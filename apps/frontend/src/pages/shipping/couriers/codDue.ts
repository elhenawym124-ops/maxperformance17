import type { DeliveryRunItem } from '../../../services/courierService';

/** Cash to collect at the door. Client parcels have no order: their amount is on the shipment itself. */
export const codDue = (shipment: Pick<DeliveryRunItem, 'order' | 'codAmount'>): number =>
  Number((shipment.order ? shipment.order.total : shipment.codAmount) || 0);
