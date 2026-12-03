import React from 'react';
import {
  HyperCategories,
  HyperCollections,
  HyperCountdown,
  HyperHero,
  HyperNewArrivals,
} from './TopSections';
import { HyperFooter } from './Footer';
import {
  HyperFavorites,
  HyperFeatured,
  HyperFeatures,
  HyperGram,
  HyperLooks,
  HyperNewsletter,
  HyperOffers,
  HyperPromos,
  HyperQuote,
  HyperStudio,
  HyperUnderTwoHundred,
} from './BottomSections';

const HyperHome: React.FC = () => (
  <div className="storefront-hyper-home bg-[#F5F1EA]">
    <HyperHero />
    <HyperNewArrivals />
    <HyperCountdown />
    <HyperCollections />
    <HyperCategories />
    <HyperFeatured />
    <HyperFavorites />
    <HyperLooks />
    <HyperPromos />
    <HyperOffers />
    <HyperStudio />
    <HyperQuote />
    <HyperUnderTwoHundred />
    <HyperFeatures />
    <HyperGram />
    <HyperNewsletter />
    <HyperFooter />
  </div>
);

export default HyperHome;
