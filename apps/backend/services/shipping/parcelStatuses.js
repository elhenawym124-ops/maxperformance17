/**
 * One status vocabulary for the office and the couriers.
 * RETURNED and DELAYED are the couriers' older names for the office's RETURNED_AT_COMPANY and
 * POSTPONED: still read everywhere, no longer written.
 */
const CURRENT_NAME = { RETURNED: 'RETURNED_AT_COMPANY', DELAYED: 'POSTPONED' };
const currentStatus = (status) => CURRENT_NAME[status] || status;

const RETURN_STATUSES = ['RETURNED', 'RETURNED_AT_COMPANY', 'RETURNED_RECEIVED'];

// A courier may report on a parcel only while it is with them
const WITH_COURIER_STATUSES = [
  'PENDING', 'ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'IN_TRANSIT', 'POSTPONED', 'DELAYED', 'FAILED',
];

module.exports = { currentStatus, RETURN_STATUSES, WITH_COURIER_STATUSES };
