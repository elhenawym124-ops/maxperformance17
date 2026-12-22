import { describe, it, expect } from 'vitest';
import {
  detectGovernorateFromAddress,
  governorates,
  stripStreetAndLandmarkGovPhrases,
  toCheckoutGovernorate,
} from '../checkoutFormHelpers';
import { getGovernorateByName } from '../../../../constants/egyptGovernorates';

describe('checkout governorate auto-detection', () => {
  it.each([
    ['جسر السويس', 'Cairo'],
    ['جسر السويس، القاهرة', 'Cairo'],
    ['طريق السويس', ''],
    ['شارع بورسعيد', ''],
    ['شارع الفيوم', ''],
    ['ميدان الإسماعيلية', ''],
    ['شارع السودان، الجيزة', 'Giza'],
    ['شارع الفيوم، الجيزة', 'Giza'],
    ['السويس، حي فيصل', 'Suez'],
    ['السويس', 'Suez'],
    ['بورسعيد، شارع الفيوم', 'Port Said'],
    ['القليوبية، قرية السلمانية', 'Qaliubiya'],
    ['القاهرة، شارع الفيوم', 'Cairo'],
    ['طنطا', 'Gharbiya'],
    ['المنصورة', 'Dakahlia'],
    ['مدينة نصر', 'Cairo'],
    // Arabic attached proclitics (ب/ل/و/ف/ك and لل)
    ['سموحة بالإسكندرية', 'Alexandria'],
    ['العين السخنة بالسويس', 'Suez'],
    ['شقة بالإسكندرية', 'Alexandria'],
    ['شقة بالقاهرة', 'Cairo'],
    ['الحي العاشر بمدينة نصر', 'Cairo'],
    ['فبالإسكندرية', 'Alexandria'],
    ['للقاهرة', 'Cairo'],
    ['وللقاهرة', 'Cairo'],
    ['للجيزة', 'Giza'],
    // شرقية/غربية بعد اسم حي تصف جزءاً منه وليست محافظة
    ['العمرانيه الغربيه', ''],
    ['العمرانية الغربية، الجيزة', 'Giza'],
    ['عزبة النخل الغربية', ''],
    ['مساكن الشرقيه', ''],
    ['المرج الشرقية، القاهرة', 'Cairo'],
    ['عين شمس الشرقية', 'Cairo'],
    ['شقة بالعمرانية الغربية', ''],
    ['بالغربية', 'Gharbiya'],
    // شارع ملتصق برقم المبنى
    ['7شارع الوادي الجديد الشرابية', ''],
    ['٧شارع الوادي الجديد الشرابية', ''],
    ['12ش بورسعيد', ''],
    ['5طريق السويس', ''],
    // المحافظات الحقيقية تظل كما هي
    ['الزقازيق الشرقية', 'Sharqia'],
    ['مساكن الشرقية، الزقازيق', 'Sharqia'],
    ['محافظة الغربية زفتى', 'Gharbiya'],
    ['الغربية', 'Gharbiya'],
    ['7 الوادي الجديد', 'New Valley'],
  ])('detectGovernorateFromAddress(%s) → %s', (text, expected) => {
    expect(detectGovernorateFromAddress(text)).toBe(expected);
  });

  it('strips street/landmark phrases but keeps explicit governorate context', () => {
    expect(stripStreetAndLandmarkGovPhrases('شارع الفيوم، الجيزة')).not.toContain('الفيوم');
    expect(stripStreetAndLandmarkGovPhrases('شارع الفيوم، الجيزة')).toContain('الجيزه');
  });

  it.each(governorates.map(({ value, label }) => [label, value]))(
    'the checkout and the quick order agree on %s',
    (label, value) => {
      const quickOrder = getGovernorateByName(value);
      expect(quickOrder?.nameAr).toBe(label);
      expect(toCheckoutGovernorate(quickOrder?.nameEn || '')).toBe(value);
      expect(toCheckoutGovernorate(value)).toBe(value);
    },
  );
});
