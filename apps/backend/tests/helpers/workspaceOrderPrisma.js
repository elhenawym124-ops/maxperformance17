/** Just enough of a database to edit the products of one order that belongs to company-1. */
module.exports = ({ order = {}, products = [], variants = [] } = {}) => {
  const created = [];
  const updates = [];
  const row = { id: 'order-1', companyId: 'company-1', orderNumber: 'ORD-X', shippingAddress: '', notes: '', status: 'PENDING', ...order };
  const owner = (variant) => products.find((product) => product.id === variant.productId)?.companyId;
  const prisma = {
    $transaction: jest.fn((work) => work(prisma)),
    order: {
      findFirst: jest.fn().mockResolvedValue(row),
      findUnique: jest.fn().mockResolvedValue(row),
      update: jest.fn(async ({ data }) => { updates.push(data); return {}; }),
    },
    orderItem: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({}),
      create: jest.fn(async ({ data }) => { created.push(data); return { id: `item-${created.length}`, ...data }; }),
    },
    product: {
      findMany: jest.fn(async ({ where }) => products
        .filter((product) => product.companyId === where.companyId && where.id.in.includes(product.id))
        .map((product) => ({ id: product.id, productVariants: variants.filter((v) => v.productId === product.id) }))),
    },
    productVariant: {
      findMany: jest.fn(async ({ where }) => variants
        .filter((variant) => where.id.in.includes(variant.id) && owner(variant) === where.product.companyId)),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
    orderStockLine: { findMany: jest.fn().mockResolvedValue([]) },
    orderInvoice: { updateMany: jest.fn().mockResolvedValue({}) },
    orderStatusHistory: { create: jest.fn().mockResolvedValue({}) },
    orderStatusDefinition: { findFirst: jest.fn().mockResolvedValue(null) },
    company: { findUnique: jest.fn().mockResolvedValue({ settings: null }) },
    guestOrder: { findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn().mockResolvedValue({}) },
    orderAssignment: { findFirst: jest.fn().mockResolvedValue({ guestOrderId: null, orderId: 'order-1', isActive: true }) },
  };
  return { prisma, created, updates };
};
