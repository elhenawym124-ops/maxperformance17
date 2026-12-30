export interface CampAgePrice {
  ageFrom: number;
  ageTo: number;
  price: number;
}

interface CampOffer {
  price?: number | null;
  /** Sent by the server when the camp is linked to packages priced by age. */
  agePrices?: CampAgePrice[] | null;
}

/** Age groups with the same price next to each other read as one: 6-8 and 9-11 at 1,500 are 6-11. */
export const campPriceTiers = (camp?: CampOffer | null): CampAgePrice[] =>
  (camp?.agePrices ?? []).reduce<CampAgePrice[]>((tiers, tier) => {
    const last = tiers[tiers.length - 1];
    if (last && last.price === tier.price && last.ageTo + 1 === tier.ageFrom) {
      return [...tiers.slice(0, -1), { ...last, ageTo: tier.ageTo }];
    }
    return [...tiers, tier];
  }, []);

/** What one child pays, or null while the age is unknown or outside the camp's ages. */
export const campPriceForAge = (camp: CampOffer | null | undefined, age: number | null): number | null => {
  const tiers = campPriceTiers(camp);
  if (tiers.length === 0) return Number(camp?.price) > 0 ? Number(camp?.price) : null;
  if (age === null || !Number.isFinite(age)) return null;
  return tiers.find((tier) => age >= tier.ageFrom && age <= tier.ageTo)?.price ?? null;
};

/** Every price a camp can cost, cheapest first. */
export const campPrices = (camp?: CampOffer | null): number[] => {
  const tiers = campPriceTiers(camp);
  const prices = tiers.length > 0 ? tiers.map((tier) => tier.price) : [Number(camp?.price)];
  return [...new Set(prices.filter((price) => price > 0))].sort((a, b) => a - b);
};

/** «6 إلى 17» when this age cannot join, null when it can. */
export const campAgeLimit = (camp: CampOffer | null | undefined, age: number): string | null => {
  const tiers = campPriceTiers(camp);
  const first = tiers[0];
  const last = tiers[tiers.length - 1];
  if (!first || !last || campPriceForAge(camp, age) !== null) return null;
  return `${first.ageFrom} إلى ${last.ageTo}`;
};
