const { generateDoctorStatementPdf, getDeliveryBlocks, getStatementRows } = require('../../services/dentalWorkOrderService');

const clinic = { name: 'سعد', clinicName: 'رشيد' };
const invoices = [
  { doctorName: 'سعد', doctor: clinic, total: 2100, discount: 2100, case: { doctorName: 'سعد', patientName: 'صفاء خليل', unitsCount: 14, workTypeName: 'PFM', unitPrice: 300, receivedDate: new Date('2026-11-14T10:00:00Z') } },
  {
    doctorName: 'سعد',
    doctor: { name: 'مركز النور' },
    total: 1050,
    // 23:30 UTC on the 1st is already the 2nd in Cairo
    caseDates: { c1: new Date('2026-11-01T23:30:00Z') },
    notes: JSON.stringify({ isConsolidated: true, items: [
      { caseId: 'c1', doctorName: 'رحاب منصور', patientName: 'اسماء', unitsCount: 3, workTypeName: 'pfm', unitPrice: 250, total: 750 },
    ] }),
  },
  { doctorName: 'سعد', doctor: clinic, total: 412.5, discount: 50, createdAt: new Date('2026-11-30T10:00:00Z') },
];

const pageCount = (buffer) => (buffer.toString('latin1').match(/\/Type \/Page\b/g) || []).length;

describe('doctor statement PDF', () => {
  test('prints the rows of the Excel sheet: one per case, oldest first', () => {
    const rows = getStatementRows(invoices);
    expect(rows.map((r) => r.cells)).toEqual([
      ['11/2/2026', 'مركز النور', 'رحاب منصور', 'اسماء', 3, 'pfm', 250, '750'],
      ['11/14/2026', 'رشيد', 'سعد', 'صفاء خليل', 14, 'PFM', 300, '2100 %50'],
      ['11/30/2026', 'رشيد', 'سعد', '-', 1, '-', 412.5, '412.5'],
    ]);
    expect(rows.map((r) => r.total)).toEqual([750, 2100, 412.5]);
  });

  test('adds no blank page for the footer, with or without invoices', async () => {
    for (const list of [invoices, []]) {
      const { buffer } = await generateDoctorStatementPdf({ company: {}, doctor: clinic, statement: { invoices: list, totals: {} } });
      expect(pageCount(buffer)).toBe(1);
      expect(buffer.toString('latin1')).not.toContain('/Subtype /Image'); // no QR code
    }
  });

  describe('delivered / not delivered', () => {
    const [single, grouped, manual] = invoices;
    const withStages = [
      { ...single, case: { ...single.case, status: 'READY' } }, // has its invoice, still at the lab
      { ...grouped, caseStatuses: { c1: 'CLOSED' } },
      manual,
    ];
    const uninvoicedCases = [
      { doctorName: 'سعد', doctor: clinic, patientName: 'هدى', unitsCount: 2, workTypeName: 'PFM', unitPrice: 300, total: 600, status: 'DESIGN', receivedDate: new Date('2026-11-10T10:00:00Z') },
    ];
    const blocks = (delivery) =>
      getDeliveryBlocks(withStages, uninvoicedCases, delivery).map((b) => [b.label, b.rows.map((r) => [r.cells[3], r.total, r.cells[8]])]);

    test('lists only the chosen cases, also those with no invoice yet', () => {
      expect(blocks('DELIVERED')).toEqual([['الإجمالي', [['اسماء', 750, 'متسلم']]]]);
      expect(blocks('PENDING')).toEqual([['الإجمالي', [['هدى', 600, 'غير متسلم'], ['صفاء خليل', 2100, 'غير متسلم']]]]);
    });

    test('gives each kind its own total when both are chosen, and keeps amounts that have no case', () => {
      expect(blocks('ALL')).toEqual([
        ['إجمالي المتسلم', [['اسماء', 750, 'متسلم'], ['-', 412.5, '-']]],
        ['إجمالي غير المتسلم', [['هدى', 600, 'غير متسلم'], ['صفاء خليل', 2100, 'غير متسلم']]],
      ]);
    });

    test('prints on one page', async () => {
      const { buffer } = await generateDoctorStatementPdf({ company: {}, doctor: clinic, statement: { invoices: withStages, uninvoicedCases, totals: {} }, delivery: 'ALL' });
      expect(pageCount(buffer)).toBe(1);
    });
  });
});
