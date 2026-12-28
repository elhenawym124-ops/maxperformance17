/**
 * Exchange (استبدال) order detection shared by Mega shipping paths.
 */

const parseMetadata = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return Array.isArray(raw) ? {} : raw;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const normalizeRequestType = (value) =>
  value === null || value === undefined ? '' : String(value).trim().toLowerCase();

const isExchangeOrder = (order = {}) => {
  const metadata = parseMetadata(order?.metadata);
  const requestTypes = [
    normalizeRequestType(order?.requestType),
    normalizeRequestType(metadata.requestType),
  ];

  if (requestTypes.some((type) => type === 'exchange' || type === 'exchanged')) return true;
  if (
    requestTypes.some((type) => type === 'return' || type === 'returned') ||
    Boolean(metadata.isPartialReturn)
  ) {
    return false;
  }

  return Boolean(
    order?.isExchange ||
      metadata.isExchange ||
      order?.originalOrderId ||
      metadata.originalOrderId ||
      order?.originalOrderNumber ||
      metadata.originalOrderNumber
  );
};

const getOriginalOrderNumber = (order = {}) => {
  const metadata = parseMetadata(order?.metadata);
  const raw = order?.originalOrderNumber || metadata.originalOrderNumber;
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  return text || null;
};

module.exports = {
  isExchangeOrder,
  getOriginalOrderNumber,
};
