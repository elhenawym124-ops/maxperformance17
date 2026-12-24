import type { DeliveryRunItem } from '../../../services/courierService';

/** The person at the door. Client parcels have no order: name, phone and number are on the shipment itself. */
export const recipientOf = (
  shipment: Pick<DeliveryRunItem, 'id' | 'order' | 'recipientName' | 'recipientPhone' | 'trackingNumber'>
) => ({
  name: (shipment.order ? shipment.order.customerName : shipment.recipientName) || 'عميل',
  phone: (shipment.order ? shipment.order.customerPhone : shipment.recipientPhone) || '',
  number: shipment.order?.orderNumber || shipment.trackingNumber || shipment.id,
});
