const { mapMegaStatus, MEGA_STATUS_MAP, normalizeMegaStatusText } = require('../../services/mega/megaStatusMap');

describe('megaStatusMap', () => {
  test('maps primary numeric status IDs to legal MaxP statuses', () => {
    expect(mapMegaStatus({ statusId: '5' })).toMatchObject({ mapsToSystem: 'DELIVERED', isKnown: true, isFinal: true });
    expect(mapMegaStatus({ statusId: 18 })).toMatchObject({ mapsToSystem: 'PARTIALLY_DELIVERED', isKnown: true, isFinal: true });
    expect(mapMegaStatus({ statusId: '13' })).toMatchObject({ mapsToSystem: 'OUT_FOR_DELIVERY' });
    expect(mapMegaStatus({ statusId: '110' })).toMatchObject({ mapsToSystem: 'LOST', isFinal: true });
    expect(mapMegaStatus({ statusId: '19' })).toMatchObject({ mapsToSystem: 'CANCELLED', isFinal: true });
    expect(mapMegaStatus({ statusId: '21' })).toMatchObject({ mapsToSystem: 'PARTIALLY_RETURNED', isFinal: true });
    expect(mapMegaStatus({ statusId: '6' })).toMatchObject({ mapsToSystem: 'ON_HOLD', isFinal: false });
    expect(MEGA_STATUS_MAP['5']).toBe('DELIVERED');
  });

  test('resolves duplicated code 7 from the status label', () => {
    expect(mapMegaStatus({ statusId: '7', statusAr: 'استبدال او جلب طرد' })).toMatchObject({
      mapsToSystem: 'PROCESSING',
      isKnown: true,
    });
    expect(mapMegaStatus({ statusId: '7', statusAr: 'تم الارتجاع' })).toMatchObject({
      mapsToSystem: 'RETURNED',
      isKnown: true,
      isFinal: true,
    });
    // Without a distinguishing label, code 7 is a safe no-op.
    expect(mapMegaStatus({ statusId: '7' })).toMatchObject({ mapsToSystem: null, isKnown: false });
  });

  test('unknown numeric status ID is always a no-op even with a known label', () => {
    const result = mapMegaStatus({ statusId: '99999', statusAr: 'تسليم ناجح', statusEn: 'Delivered' });
    expect(result.isKnown).toBe(false);
    expect(result.mapsToSystem).toBeNull();
  });

  test('falls back to normalized text only when no status_id is sent', () => {
    expect(mapMegaStatus({ statusEn: 'Delivery Failed' })).toMatchObject({ mapsToSystem: 'OUT_FOR_DELIVERY', isKnown: true });
    expect(mapMegaStatus({ statusAr: 'تسليم ناجح' })).toMatchObject({ mapsToSystem: 'DELIVERED', isKnown: true });
    expect(mapMegaStatus({ statusAr: 'حالة غير معروفة' })).toMatchObject({ mapsToSystem: null, isKnown: false });
    expect(mapMegaStatus({})).toMatchObject({ mapsToSystem: null, isKnown: false });
  });

  test('normalizes Arabic diacritics and separators', () => {
    expect(normalizeMegaStatusText('  تَسْلِيمٌ  ناجح ')).toBe(normalizeMegaStatusText('تسليم ناجح'));
  });
});
