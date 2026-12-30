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
 * last paid ones open again for the money taken back, the last of them in part.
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

  for (let i = list.length - 1; reopen && covered < -0.009 && i >= 0; i -= 1) {
    const amount = money(list[i].amount);
    if (!isPaid(list[i]) || amount <= 0) continue;
    const takenBack = Math.min(amount, -covered);
    list[i].status = 'PENDING';
    delete list[i].paidAt;
    if (takenBack < amount - 0.009) list[i].dueAmount = takenBack;
    covered = money(covered + takenBack);
  }
  return list;
};

/** What to collect for one installment now. */
const installmentDue = (inst) => money(inst?.dueAmount ?? inst?.amount);

/** Part of `finalAmount` that came from earlier terms, not from the price of this one. */
const carriedTotal = (installments) => money(
  parseInstallments(installments).filter((inst) => inst?.carried).reduce((sum, inst) => sum + money(inst.amount), 0)
);

/**
 * A renewed term: its price plus what the student still owes of the one before.
 * The old debt stays as installments marked `carried`, with their numbers and due
 * dates, so it is collected first and never counts as the price of the next renewal.
 * Money without an agreed date gets no due date: nobody is reminded of it as late.
 */
const renewTerm = (enrollment, { amountPaid = 0, paidAt = null } = {}) => {
  const price = money(Math.max(
    0,
    Number(enrollment.finalAmount || enrollment.package?.price || 0) - carriedTotal(enrollment.installments)
  ));
  const carried = money(Math.max(0, money(enrollment.finalAmount) - money(enrollment.amountPaid)));
  if (carried <= 0.009) return { price, carried: 0, finalAmount: price, installments: [] };

  const before = settleInstallments(enrollment);
  const lastNumber = before.reduce((max, inst) => Math.max(max, Number(inst.installmentNumber) || 0), before.length);
  let open = before.filter((inst) => !isPaid(inst)).map((inst, index) => ({
    installmentNumber: Number(inst.installmentNumber) || index + 1,
    amount: installmentDue(inst),
    dueDate: inst.dueDate || null,
    status: 'PENDING',
    carried: true,
  }));
  const listed = open.reduce((sum, inst) => sum + inst.amount, 0);
  if (Math.abs(listed - carried) > 0.009) {
    open = [{ installmentNumber: lastNumber + 1, amount: carried, dueDate: null, status: 'PENDING', carried: true }];
  }
  if (price > 0) {
    const last = Math.max(lastNumber, ...open.map((inst) => inst.installmentNumber));
    open.push({ installmentNumber: last + 1, amount: price, dueDate: null, status: 'PENDING' });
  }
  const finalAmount = money(price + carried);
  return {
    price,
    carried,
    finalAmount,
    installments: settleInstallments({ installments: open, finalAmount, amountPaid }, { paidAt }),
  };
};

module.exports = { settleInstallments, installmentDue, carriedTotal, renewTerm };
