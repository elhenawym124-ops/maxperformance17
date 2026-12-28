// Read-only: which stores sell a product that has colours/sizes and quantity offers. Prints ids and counts only (public logs).
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

prisma.$queryRaw`
  SELECT p."companyId" AS company, COUNT(*)::int AS products, MIN(p.id) AS sample
  FROM products p
  WHERE p."isActive" = true AND p."deletedAt" IS NULL
    AND p.metadata ~ '"(quantityOffers|volumeDiscounts)"[[:space:]]*:[[:space:]]*[[][[:space:]]*[{]'
    AND EXISTS (SELECT 1 FROM product_variants v WHERE v."productId" = p.id AND v."isActive" = true)
  GROUP BY p."companyId"
  ORDER BY products DESC`
  .then((rows) => {
    console.log(`QUANTITY_OFFER_STORES ${rows.length}`);
    rows.forEach((row) => console.log(`STORE ${row.company} products=${row.products} sample=${row.sample}`));
  })
  .catch((error) => {
    console.error('AUDIT_FAILED', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
