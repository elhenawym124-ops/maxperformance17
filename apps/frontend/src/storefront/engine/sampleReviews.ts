import type { StorefrontTheme } from '../types/theme.types';

type Json = Record<string, unknown>;

const SAMPLE_CLAIMS = ['rating', 'verified', 'isVerified', 'verifiedPurchase'];

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A review is an object, or a "name|role|quote|avatar|rating" line. */
const reviewText = (review: unknown): string =>
  String(
    (isRecord(review)
      ? (review['comment'] ?? review['quote'] ?? review['text'])
      : String(review).split('|')[2]) ?? '',
  ).trim();

const mapReviews = (node: unknown, visit: (review: unknown) => unknown): unknown => {
  if (Array.isArray(node)) {
    return node.map((item) => mapReviews(item, visit));
  }
  if (!isRecord(node)) {
    return node;
  }
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => {
      if (key === 'reviews' && Array.isArray(value)) {
        return [key, value.map(visit)];
      }
      if (key === 'reviews' && typeof value === 'string') {
        return [key, value.split('\n').map(visit).join('\n')];
      }
      return [key, mapReviews(value, visit)];
    }),
  );
};

/**
 * Theme files ship example reviews. No customer gave those ratings, so they lose
 * their stars and "verified" mark, even in pages a store saved with the example
 * text still in them. Reviews the merchant wrote are left as they are.
 */
export const withoutSampleRatings = (
  theme: StorefrontTheme,
  preset: StorefrontTheme,
): StorefrontTheme => {
  const samples = new Set<string>();
  mapReviews(preset.pages, (review) => {
    samples.add(reviewText(review));
    return review;
  });
  samples.delete('');
  if (samples.size === 0) {
    return theme;
  }

  const pages = mapReviews(theme.pages, (review) => {
    if (!samples.has(reviewText(review))) {
      return review;
    }
    if (isRecord(review)) {
      return Object.fromEntries(
        Object.entries(review).filter(([key]) => !SAMPLE_CLAIMS.includes(key)),
      );
    }
    return String(review).split('|').slice(0, 4).join('|');
  });
  return { ...theme, pages: pages as StorefrontTheme['pages'] };
};
