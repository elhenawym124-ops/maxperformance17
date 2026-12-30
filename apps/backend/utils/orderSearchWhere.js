// Above this many matches the id list costs more than it saves.
const MAX_SEARCH_IDS = 2000;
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
  if (byOrder.length > MAX_SEARCH_IDS || byCustomer.length > MAX_SEARCH_IDS) return fullCondition;

  return { id: { in: [...new Set([...byOrder, ...byCustomer].map((order) => order.id))] } };
}

module.exports = { buildOrderSearchWhere, MAX_SEARCH_IDS };
