const {
  formatPdfDate,
  resolvePdfDateEntries,
  expandPdfOrderItems,
} = require('../../services/shipping/pdfTemplates/pdfShared');
const { generateShipmentPdf } = require('../../services/shipping/waybillPdfService');

describe('A6 shipping PDF date and quantity-split options', () => {
  const sampleOrderDate = new Date(2026, 11, 20, 15, 45, 0);
  const samplePrintDate = new Date(2026, 11, 26, 9, 15, 0);

  const sampleShipment = {
    id: 'ship-pdf-1',
    trackingNumber: 'TRK-PDF-001',
    barcode: 'TRK-PDF-001',
    recipientName: 'سارة علي',
    recipientPhone: '01099887766',
    destinationGovernorate: 'القاهرة',
    destinationCity: 'المعادي',
    destinationAddress: 'شارع 9',
    codAmount: 650,
    cost: 50,
    createdAt: sampleOrderDate,
    company: { name: 'سوان', phone: '01000000000', address: 'القاهرة' },
    order: {
      orderNumber: 'ORD-55',
      createdAt: sampleOrderDate,
      orderItems: [
        {
          id: 'item-1',
          productName: 'حذاء جلدي',
          quantity: 3,
          price: 200,
          total: 600,
        },
      ],
    },
  };

  it('formats PDF dates with and without time', () => {
    expect(formatPdfDate(sampleOrderDate, false)).toBe('20/12/2026');
    expect(formatPdfDate(sampleOrderDate, true)).toBe('20/12/2026 03:45 PM');
    expect(formatPdfDate(samplePrintDate, true)).toBe('26/12/2026 09:15 AM');
  });

  it('resolves none, order-only, print-only, and both PDF date entries', () => {
    expect(resolvePdfDateEntries(sampleShipment, {}, samplePrintDate)).toEqual([]);
    expect(
      resolvePdfDateEntries(sampleShipment, { showOrderDate: true }, samplePrintDate),
    ).toHaveLength(1);
    expect(
      resolvePdfDateEntries(
        sampleShipment,
        { showOrderDate: true, showPrintDate: true, showDateTime: true },
        samplePrintDate,
      ),
    ).toEqual([
      { kind: 'order', labelAr: 'تاريخ الطلب:', value: '20/12/2026 03:45 PM' },
      { kind: 'print', labelAr: 'تاريخ الطباعة:', value: '26/12/2026 09:15 AM' },
    ]);
  });

  it('expands multi-quantity PDF items into 1 row per piece with exact total preservation', () => {
    const items = [{ id: '1', productName: 'حذاء', quantity: 3, price: 33.33, total: 100 }];
    expect(expandPdfOrderItems(items, false)).toHaveLength(1);

    const expanded = expandPdfOrderItems(items, true);
    expect(expanded).toHaveLength(3);
    expect(expanded.map((it) => `${it.__pieceIndex}/${it.__pieceCount}:${it.quantity}:${it.total}`)).toEqual([
      '1/3:1:33.33',
      '2/3:1:33.33',
      '3/3:1:33.34',
    ]);
  });

  describe('printed text', () => {
    const { shapeArabic, hasArabic } = require('../../utils/arabicShaping');
    const { renderInvoicePage } = require('../../services/shipping/pdfTemplates/invoiceTemplate');
    const { renderWaybillPage } = require('../../services/shipping/pdfTemplates/waybillTemplate');
    const { renderPickupSlipPage } = require('../../services/shipping/pdfTemplates/pickupSlipTemplate');

    // Records every text() call instead of drawing. shapeArabic reverses numbers and Latin words so the PDF
    // library turns them back; applying it again gives what a person reads on the paper.
    const printed = (render, shipment, displayOptions = {}) => {
      const texts = [];
      const doc = new Proxy({}, { get: (_, key) => (...args) => { if (key === 'text') texts.push(String(args[0])); return key === 'heightOfString' || key === 'widthOfString' ? 10 : doc; } });
      render(doc, shipment, null, { displayOptions, printedAt: samplePrintDate });
      return texts.map((text) => (hasArabic(text) ? shapeArabic(text) : text));
    };
    const withQuantity = (quantity) => ({
      ...sampleShipment,
      merchantOrderId: 'ORD-55-1042',
      order: { ...sampleShipment.order, orderItems: [{ id: 'i1', productName: 'shoe', quantity, price: 100, total: 100 * quantity }] },
    });

    it.each([['invoice', renderInvoicePage], ['waybill', renderWaybillPage]])('prints phone and order number the right way round: %s', (_, render) => {
      const page = printed(render, withQuantity(1)).join('\n');
      expect(page).toContain('01099887766');
      expect(page).toContain('ORD-55-1042');
    });

    it('prints the shipper phone the right way round on the pickup slip', () => {
      expect(printed(renderPickupSlipPage, withQuantity(1)).join('\n')).toContain('01000000000');
    });

    it('keeps the order number when dates are shown', () => {
      const page = printed(renderInvoicePage, withQuantity(1), { showOrderDate: true, showPrintDate: true }).join('\n');
      for (const part of ['20/12/2026', '26/12/2026', 'ORD-55-1042']) expect(page).toContain(part);
    });

    it('says how many pieces did not fit', () => {
      const texts = printed(renderInvoicePage, withQuantity(6), { splitItemQuantityRows: true });
      expect(texts.filter((text) => text.includes('shoe'))).toHaveLength(3);
      expect(texts.some((text) => text.startsWith('+3 '))).toBe(true);
    });

    it('adds no such row when every piece fits', () => {
      const texts = printed(renderInvoicePage, withQuantity(4), { splitItemQuantityRows: true });
      expect(texts.filter((text) => text.includes('shoe'))).toHaveLength(4);
      expect(texts.some((text) => text.startsWith('+'))).toBe(false);
    });
  });

  it('generates valid PDF buffers for WAYBILL and INVOICE with date and split options', async () => {
    const buf = await generateShipmentPdf(sampleShipment, {
      template: 'BOTH',
      displayOptions: {
        showOrderDate: true,
        showPrintDate: true,
        showDateTime: true,
        splitItemQuantityRows: true,
      },
      printedAt: samplePrintDate,
    });

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 4).toString()).toBe('%PDF');
    expect(buf.length).toBeGreaterThan(1000);
  });
});
