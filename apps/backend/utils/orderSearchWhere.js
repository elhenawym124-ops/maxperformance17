// A query takes at most 32,767 values, and the caller's other filters need some of them.
const MAX_SEARCH_IDS = 20000;
// The trigram indexes cannot answer a shorter search text.
const MIN_INDEXED_LENGTH = 3;

/**
 * Prisma filter for "an order field OR a field of its customer contains the text".
 *
 * An OR across `orders` and `customers` in one query cannot use the indexes of
 * either table: every order of the company is read and joined. So each side is
 * asked alone and the caller filters on the ids found. When the text matches too
 * many orders, the same condition is returned with a single join instead of one
 * join per customer field.
 */
async function buildOrderSearchWhere(prisma, { companyWhere, searchText, orderFields, customerFields }) {
  const customerMatch = { customer: { OR: customerFields } };
  const fullCondition = { OR: [...orderFields, customerMatch] };
  if (searchText.length < MIN_INDEXED_LENGTH) return fullCondition;

  const findIds = (match) => prisma.order.findMany({
    where: { ...companyWhere, ...match },
    select: { id: true },
    take: MAX_SEARCH_IDS + 1
  });
  const [byOrder, byCustomer] = await Promise.all([findIds({ OR: orderFields }), findIds(customerMatch)]);
  const ids = new Set([...byOrder, ...byCustomer].map((order) => order.id));
  return ids.size > MAX_SEARCH_IDS ? fullCondition : { id: { in: [...ids] } };
}

module.exports = { buildOrderSearchWhere, MAX_SEARCH_IDS };
