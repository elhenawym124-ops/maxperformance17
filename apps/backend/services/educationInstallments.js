/**
 * One rule for installments: what is still open must equal what the student still
 * owes. Money is also taken outside the installments (first payment, an ordinary
 * payment, a discount code), so the saved status alone can ask for it twice.
 */
const money = (value) => Math.round((Number(value) || 0) * 100) / 100;
const isPaid = (inst) => String(inst?.status || '').toUpperCase() === 'PAID';

const parseInstallments = (value) => {
  try {
    const list = Array.isArray(value) ? value : JSON.parse(value || '[]');
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
};

/**
 * The installments as they stand after `amountPaid` of `finalAmount`. Those already
 * covered come back PAID; one covered in part carries `dueAmount`, what is left of it.
 * `paidAt` is written on the ones settled now. `reopen` is for a reversed payment: the
 * last paid ones open again as far as the money taken back reaches.
 */
const settleInstallments = ({ installments, finalAmount, amountPaid }, { paidAt = null, reopen = false } = {}) => {
  const list = parseInstallments(installments).map(({ dueAmount, ...inst }) => inst);
  const total = money(finalAmount);
  if (!list.length || total <= 0) return list;

  const open = list.filter((inst) => !isPaid(inst)).reduce((sum, inst) => sum + money(inst.amount), 0);
  let covered = money(open - Math.max(0, money(total - money(amountPaid))));

  for (const inst of list) {
    if (isPaid(inst)) continue;
    const amount = money(inst.amount);
    if (covered < amount - 0.009) {
      if (covered > 0.009) inst.dueAmount = money(amount - covered);
      break;
    }
    inst.status = 'PAID';
    if (paidAt) inst.paidAt = paidAt.toISOString();
    covered = money(covered - amount);
  }

  for (let i = list.length - 1; reopen && i >= 0; i -= 1) {
    const amount = money(list[i].amount);
    if (!isPaid(list[i]) || amount <= 0 || -covered < amount - 0.009) continue;
    list[i].status = 'PENDING';
    delete list[i].paidAt;
    covered = money(covered + amount);
  }
  return list;
};

/** What to collect for one installment now. */
const installmentDue = (inst) => money(inst?.dueAmount ?? inst?.amount);

module.exports = { settleInstallments, installmentDue };
