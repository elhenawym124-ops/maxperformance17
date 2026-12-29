/** Marks the installments the first payment already covers, so they are not asked for again. */
const markCoveredInstallments = (installments, paidNow, paidAt = new Date()) => {
  if (!Array.isArray(installments)) return [];
  let left = Number(paidNow) || 0;
  let covered = true;
  return installments.map((inst) => {
    const amount = Number(inst?.amount) || 0;
    covered = covered && amount > 0 && left >= amount - 0.009;
    if (!covered || String(inst.status || '').toUpperCase() === 'PAID') return inst;
    left -= amount;
    return { ...inst, status: 'PAID', paidAt: paidAt.toISOString() };
  });
};

module.exports = { markCoveredInstallments };
