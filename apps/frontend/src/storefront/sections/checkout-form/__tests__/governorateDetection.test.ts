import { describe, it, expect } from 'vitest';
import {
  detectGovernorateFromAddress,
  stripStreetAndLandmarkGovPhrases,
} from '../checkoutFormHelpers';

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
  ])('detectGovernorateFromAddress(%s) → %s', (text, expected) => {
    expect(detectGovernorateFromAddress(text)).toBe(expected);
  });

  it('strips street/landmark phrases but keeps explicit governorate context', () => {
    expect(stripStreetAndLandmarkGovPhrases('شارع الفيوم، الجيزة')).not.toContain('الفيوم');
    expect(stripStreetAndLandmarkGovPhrases('شارع الفيوم، الجيزة')).toContain('الجيزه');
  });
});
