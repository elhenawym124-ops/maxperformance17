// Company-scoped transaction wrapper with PostgreSQL advisory lock.

async function runWithCompanyLock(prisma, companyId, fn) {
  const lockKey = `education_demo_lead_distribution:${companyId}`;
  const acquire = async (client) => {
    if (typeof client.$executeRaw === 'function') {
      await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    } else if (typeof client.$executeRawUnsafe === 'function') {
      await client.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', lockKey);
    } else if (typeof client.$queryRawUnsafe === 'function') {
      await client.$queryRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', lockKey);
    }
  };
  if (typeof prisma.$transaction === 'function') {
    return prisma.$transaction(async (tx) => {
      await acquire(tx);
      return fn(tx);
    });
  }
  await acquire(prisma);
  return fn(prisma);
}


module.exports = { runWithCompanyLock };
