import { fetchUninvoicedSummary, type DentalInvoice } from "../../shared";

/** Cases with no invoice yet, shaped as invoices so the sheet builds their rows the same way. */
export async function fetchUninvoicedCases(only: {
  doctorId?: string;
  from?: string;
  to?: string;
}): Promise<DentalInvoice[]> {
  const { doctors } = await fetchUninvoicedSummary(true, only);
  return doctors.flatMap((doctor) =>
    doctor.cases.map((c) => ({
      id: c.id,
      doctorName: c.doctorName || doctor.doctorName,
      doctor: { id: doctor.doctorId || "", name: doctor.doctorName, clinicName: doctor.clinicName || undefined },
      createdAt: c.receivedDate,
      total: c.total,
      discount: c.discount,
      paid: 0,
      remaining: c.total,
      case: c,
    }))
  );
}
