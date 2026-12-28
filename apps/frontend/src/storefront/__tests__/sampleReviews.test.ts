import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutSampleRatings } from '../engine/sampleReviews';
import type { StorefrontTheme } from '../types/theme.types';

const themeWith = (reviews: unknown): StorefrontTheme =>
  ({ id: 't', pages: { home: { sections: [{ type: 'reviews', settings: { reviews } }] } } }) as unknown as StorefrontTheme;
const reviewsOf = (theme: StorefrontTheme) =>
  (theme.pages as any).home.sections[0].settings.reviews;

const sample = { name: 'مثال', comment: 'نص تجريبي', rating: 5, isVerified: true };

describe('withoutSampleRatings', () => {
  it('drops stars and the verified mark from the example reviews', () => {
    const preset = themeWith([sample]);
    expect(reviewsOf(withoutSampleRatings(preset, preset))).toEqual([
      { name: 'مثال', comment: 'نص تجريبي' },
    ]);
  });

  it('leaves no made-up rating in the reviews of any theme file', () => {
    const dir = path.resolve(__dirname, '../themes');
    const rated = fs
      .readdirSync(dir)
      .filter((file) => file.endsWith('.json') && file !== 'themes-manifest.json')
      .filter((file) => {
        const preset = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as StorefrontTheme;
        let found = false;
        JSON.stringify(withoutSampleRatings(preset, preset).pages ?? {}, (key, value) => {
          if (key === 'reviews' && /"(rating|verified|isVerified)":/.test(JSON.stringify(value))) {
            found = true;
          }
          if (key === 'reviewsCount' || key === 'ratingSummary') found = true;
          return value;
        });
        return found;
      });
    expect(rated).toEqual([]);
  });

  it('keeps the rating on a review the merchant wrote', () => {
    const own = { name: 'سارة', comment: 'وصل بسرعة', rating: 4, verified: true };
    const result = withoutSampleRatings(themeWith([sample, own]), themeWith([sample]));
    expect(reviewsOf(result)[1]).toEqual(own);
  });

  it('handles reviews written as text lines', () => {
    const preset = themeWith('مثال|عميل|نص تجريبي||5');
    const saved = themeWith('مثال|عميل|نص تجريبي||5\nسارة|عميلة|وصل بسرعة||4');
    expect(reviewsOf(withoutSampleRatings(saved, preset))).toBe(
      'مثال|عميل|نص تجريبي|\nسارة|عميلة|وصل بسرعة||4',
    );
  });
});
