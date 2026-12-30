/**
 * Student account statement for the education module (packages + payments).
 *
 * Scope: enrollment charges of one student, their discounts, and the payments
 * linked to those enrollments. Group-fee collections are intentionally excluded
 * so the running balance never mixes recurring fees with package invoices.
 */

const { carriedTotal } = require('./educationInstallments');

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

const formatDate = (value) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * What one enrollment cost and what was paid for it. The balance it leaves is the
 * same amount the dues page asks for: `finalAmount - amountPaid` while it is active,
 * nothing once it is stopped.
 *
 * A renewal starts `amountPaid` again on the same row, so money in the ledger above
 * it paid for earlier terms. `finalAmount` is already after the discount.
 */
const enrollmentEvents = (enrollment, payments) => {
  const name = enrollment.package?.name || 'باقة';
  const start = enrollment.enrollmentDate;
  const event = (date, type, label, debit, credit = 0) => ({ date, type, label, debit, credit, reference: enrollment.id });
  const collected = money(payments.reduce((sum, row) => sum + money(row.amount) - money(row.reversedAmount), 0));

  if (enrollment.isActive === false) {
    return collected > 0.009 ? [event(start, 'CHARGE', `اشتراك ${name} (موقوف)`, collected)] : [];
  }

  const paid = money(enrollment.amountPaid);
  const total = money(enrollment.finalAmount
    ?? (enrollment.paymentStatus === 'COMPLETED' ? paid : enrollment.package?.price));
  const carried = Math.min(total, carriedTotal(enrollment.installments));
  const earlierTerms = money(Math.max(0, collected - paid) + carried);
  const discount = money(enrollment.discountAmount);
  const renewals = payments.filter((row) => row.source === 'RENEWAL');
  const termStart = renewals.length ? renewals[renewals.length - 1].paidAt : start;

  const events = [];
  if (earlierTerms > 0.009) events.push(event(start, 'CHARGE', `فترات سابقة - ${name}`, earlierTerms));
  if (paid - collected > 0.009) {
    events.push(event(start, 'PAYMENT', 'مدفوع قبل سجل المدفوعات', 0, money(paid - collected)));
  }
  events.push(event(termStart, 'CHARGE', `اشتراك ${name}`, money(total - carried + discount)));
  if (discount > 0) events.push(event(termStart, 'DISCOUNT', 'خصم', 0, discount));
  return events;
};

async function buildStatement(prisma, { companyId, studentId, months = 12 } = {}) {
  const safeMonths = Math.min(36, Math.max(1, Number(months) || 12));
  const now = new Date();
  const rangeStart = new Date(now.getFullYear(), now.getMonth() - (safeMonths - 1), 1);

  const [student, company] = await Promise.all([
    prisma.educationStudent.findFirst({
      where: { id: studentId, companyId },
      select: {
        id: true, code: true, firstName: true, lastName: true, phone: true,
        customer: { select: { firstName: true, lastName: true, phone: true } },
      },
    }),
    prisma.company.findUnique({
      where: { id: companyId },
      select: { name: true, phone: true, address: true },
    }).catch(() => null),
  ]);

  if (!student) return null;

  const enrollments = await prisma.educationEnrollment.findMany({
    where: { companyId, studentId },
    orderBy: { enrollmentDate: 'asc' },
    select: {
      id: true, enrollmentDate: true, finalAmount: true, discountAmount: true,
      amountPaid: true, paymentStatus: true, installments: true, isActive: true,
      package: { select: { name: true, price: true } },
    },
  });

  const enrollmentIds = enrollments.map((row) => row.id);
  const payments = enrollmentIds.length
    ? await prisma.educationPayment.findMany({
      where: {
        companyId,
        enrollmentId: { in: enrollmentIds },
        status: { in: ['COMPLETED', 'PARTIALLY_REVERSED'] },
      },
      orderBy: { paidAt: 'asc' },
      select: {
        id: true, paymentNumber: true, amount: true, reversedAmount: true,
        method: true, paidAt: true, enrollmentId: true, source: true,
      },
    })
    : [];

  const events = enrollments.flatMap((enrollment) => enrollmentEvents(
    enrollment,
    payments.filter((row) => row.enrollmentId === enrollment.id)
  ));
  const sumOf = (type, side) => money(events
    .filter((event) => event.type === type)
    .reduce((sum, event) => sum + event[side], 0));
  const totalCharges = sumOf('CHARGE', 'debit');
  const totalDiscounts = sumOf('DISCOUNT', 'credit');

  let totalPaid = sumOf('PAYMENT', 'credit');
  let totalRefunded = 0;
  for (const payment of payments) {
    const amount = money(payment.amount);
    const reversed = money(payment.reversedAmount);
    const net = money(amount - reversed);
    totalPaid = money(totalPaid + net);
    if (reversed > 0) totalRefunded = money(totalRefunded + reversed);

    events.push({
      date: payment.paidAt,
      type: 'PAYMENT',
      label: `سداد ${payment.paymentNumber || ''}`.trim(),
      debit: 0,
      credit: net,
      reference: payment.id,
      method: payment.method || null,
    });
  }

  events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // Everything before the period is one opening line, so the balance is still the full one.
  const isBefore = (event) => new Date(event.date).getTime() < rangeStart.getTime();
  const opening = money(events.filter(isBefore).reduce((sum, event) => sum + event.debit - event.credit, 0));
  const shown = events.filter((event) => !isBefore(event));
  if (shown.length < events.length) {
    shown.unshift({
      date: rangeStart,
      type: 'OPENING',
      label: 'رصيد سابق',
      debit: Math.max(0, opening),
      credit: Math.max(0, -opening),
    });
  }

  let running = 0;
  const lines = shown.map((event) => {
    running = money(running + money(event.debit) - money(event.credit));
    return {
      date: event.date,
      dateLabel: formatDate(event.date),
      type: event.type,
      label: event.label,
      method: event.method || null,
      debit: money(event.debit),
      credit: money(event.credit),
      balance: running,
      reference: event.reference || null,
    };
  });

  return {
    student: {
      id: student.id,
      code: student.code || null,
      name: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
      phone: student.phone || student.customer?.phone || null,
      guardianName: `${student.customer?.firstName || ''} ${student.customer?.lastName || ''}`.trim() || null,
    },
    company: {
      name: company?.name || 'المركز التعليمي',
      phone: company?.phone || null,
      address: company?.address || null,
    },
    period: { from: rangeStart, to: now, months: safeMonths },
    totals: {
      charges: totalCharges,
      discounts: totalDiscounts,
      paid: totalPaid,
      refunded: totalRefunded,
      balance: money(totalCharges - totalDiscounts - totalPaid),
    },
    lines,
  };
}

module.exports = { buildStatement, formatDate };
