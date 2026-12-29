/**
 * Links students to partners on their own, from two traces they leave:
 * - a partner discount code they used (education_coupon_redemptions), and
 * - a Demo Day booking made from the partner link (?ref=CODE in landingUrl)
 *   that staff later turned into a student.
 * Only students with no partner yet are linked, never one that staff took off a
 * partner; the earliest trace wins, and
 * the link starts at that trace so the payment that came with it counts.
 */

const REF_PATTERN = /[?&]ref=([A-Za-z0-9_-]{2,24})/i;

function refFromUrl(url) {
  if (!url) return null;
  try {
    const value = new URL(url).searchParams.get('ref');
    if (value) return value.trim().toUpperCase();
  } catch {
    // Not a full URL: fall back to the pattern.
  }
  const match = String(url).match(REF_PATTERN);
  return match ? match[1].toUpperCase() : null;
}

/** Earliest candidate per student from redemptions and converted bookings (pure). */
function pickCandidates({ partners, redemptions = [], paymentsById = new Map(), attendees = [], linkedStudentIds = new Set() }) {
  const active = partners.filter((p) => p.isActive);
  const byCoupon = new Map(active.filter((p) => p.couponId).map((p) => [p.couponId, p.id]));
  const byCode = new Map(active.map((p) => [String(p.code || '').toUpperCase(), p.id]));
  const best = new Map();
  const offer = (studentId, partnerId, at, channel) => {
    if (!studentId || !partnerId || linkedStudentIds.has(studentId)) return;
    const when = new Date(at);
    if (Number.isNaN(when.getTime())) return;
    const current = best.get(studentId);
    if (!current || when < current.at) best.set(studentId, { studentId, partnerId, at: when, channel });
  };

  for (const r of redemptions) {
    const partnerId = byCoupon.get(r.couponId);
    if (!partnerId) continue;
    const paidAt = r.paymentId ? paymentsById.get(r.paymentId)?.paidAt : null;
    const at = paidAt && new Date(paidAt) < new Date(r.createdAt) ? paidAt : r.createdAt;
    offer(r.studentId, partnerId, at, 'COUPON');
  }
  for (const a of attendees) {
    const code = refFromUrl(a.landingUrl);
    const partnerId = code ? byCode.get(code) : null;
    if (partnerId) offer(a.convertedStudentId, partnerId, a.createdAt, 'LINK');
  }
  return [...best.values()];
}

/** Create the missing links for one company inside the caller's transaction. */
async function autoAttributeStudents(tx, companyId, partners) {
  const active = partners.filter((p) => p.isActive);
  if (active.length === 0) return 0;
  const couponIds = active.map((p) => p.couponId).filter(Boolean);

  const [links, redemptions, attendees] = await Promise.all([
    tx.educationPartnerStudent.findMany({ where: { companyId }, select: { studentId: true } }),
    couponIds.length
      ? tx.educationCouponRedemption.findMany({
          where: { companyId, couponId: { in: couponIds }, studentId: { not: null } },
          select: { studentId: true, couponId: true, paymentId: true, createdAt: true },
        })
      : [],
    tx.educationDemoAttendee.findMany({
      where: { companyId, convertedStudentId: { not: null }, landingUrl: { contains: 'ref=', mode: 'insensitive' } },
      select: { convertedStudentId: true, landingUrl: true, createdAt: true },
    }),
  ]);
  if (redemptions.length === 0 && attendees.length === 0) return 0;

  const paymentIds = [...new Set(redemptions.map((r) => r.paymentId).filter(Boolean))];
  const payments = paymentIds.length
    ? await tx.educationPayment.findMany({ where: { companyId, id: { in: paymentIds } }, select: { id: true, paidAt: true } })
    : [];

  const candidates = pickCandidates({
    partners,
    redemptions,
    paymentsById: new Map(payments.map((p) => [p.id, p])),
    attendees,
    linkedStudentIds: new Set(links.map((l) => l.studentId)),
  });
  if (candidates.length === 0) return 0;

  // Only students that really belong to this company and that staff did not unlink.
  const candidateIds = candidates.map((c) => c.studentId);
  const [existing, removals] = await Promise.all([
    tx.educationStudent.findMany({ where: { companyId, id: { in: candidateIds } }, select: { id: true } }),
    tx.educationPartnerAttributionLog.findMany({
      where: { companyId, studentId: { in: candidateIds }, toPartnerId: null },
      select: { studentId: true },
    }),
  ]);
  const removed = new Set(removals.map((r) => r.studentId));
  const valid = new Set(existing.map((s) => s.id).filter((id) => !removed.has(id)));
  const rows = candidates.filter((c) => valid.has(c.studentId));
  if (rows.length === 0) return 0;

  const created = await tx.educationPartnerStudent.createMany({
    data: rows.map((c) => ({ companyId, studentId: c.studentId, partnerId: c.partnerId, attributedAt: c.at, channel: c.channel })),
    skipDuplicates: true,
  });
  await tx.educationPartnerAttributionLog.createMany({
    data: rows.map((c) => ({
      companyId,
      studentId: c.studentId,
      fromPartnerId: null,
      toPartnerId: c.partnerId,
      channel: c.channel,
      reason: c.channel === 'COUPON' ? 'تلقائي: كود خصم الشريك' : 'تلقائي: رابط الشريك',
      actorUserId: null,
    })),
  });
  return created.count;
}

module.exports = { refFromUrl, pickCandidates, autoAttributeStudents };
