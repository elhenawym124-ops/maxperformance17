import React from 'react';
import { Link } from 'react-router-dom';
import { HeroBannerProps, HeroVariantProps } from './hero-banner/heroTypes';
import { useHeroBannerController } from './hero-banner/useHeroBannerController';
import {
  CenteredHero,
  GracefulBannerHero,
  LegacyImageSliderHero,
  RetailCommandHero,
  RetailDirectBannerHero,
  SpeedBannerHero,
} from './hero-banner/RetailAndMediaHeroes';
import {
  RunwayGridHero,
  WardrobePlannerHero,
  ModestCascadeHero,
  SoftShowcaseHero,
  BoutiqueMuseHero,
  FashionBillboardHero,
  StyleLedgerHero,
} from './hero-banner/FashionHeroVariants';
import {
  DropBoardHero,
  LayeredParallaxSkyHero,
  SplitPanelHero,
  ScentPortraitHero,
  NatureBreezeHero,
  CinematicPlinthHero,
  GroomingProHero,
} from './hero-banner/SpecializedEditorialHeroes';
import {
  ElessiSpotlightHero,
  ElessiDualMerchHero,
  ElessiPromoCascadeHero,
  ElessiUtilityStageHero,
  ElessiSoftDepartmentsHero,
  ElessiOrganicHarvestHero,
  ElessiPlantSliderHero,
  ElessiBikeHero,
} from './hero-banner/ElessiLifestyleHeroes';
import {
  ElessiDigitalLaunchHero,
  ElessiBagHero,
  ElessiBeautyRitualHero,
  ElessiGarageCommandHero,
  ElessiJewelSalonHero,
  ElessiPetSunroomHero,
} from './hero-banner/ElessiSpecialtyHeroes';
import {
  ButcherCounterHero,
  ButcherAtelierHero,
  FarmisonButcherHero,
} from './hero-banner/ButcherHeroes';
import { DentalPrecisionHero } from './hero-banner/DentalPrecisionHero';
import { SkillLabAcademyHero } from './hero-banner/SkillLabAcademyHero';
import Academy3DWaveHero from './hero-banner/Academy3DWaveHero';
import { EasyOrdersMasonryHero } from './hero-banner/EasyOrdersMasonryHero';
import { DawnImageBanner } from './hero-banner/DawnImageBanner';
import { ShofyBannerHero } from './hero-banner/ShofyBannerHero';
import { MarketplaceSliderHero } from './hero-banner/MarketplaceSliderHero';
import { BabyShopBanner } from './hero-banner/BabyShopBanner';
import { WoodMartOrganicHero } from './hero-banner/WoodMartOrganicHero';
import { ImpactSoundHero } from './hero-banner/ImpactSoundHero';

const HyperEditorialHero: React.FC<HeroVariantProps> = (props) => {
  const main = props.slides?.[0];
  const sides = (props.slides || []).slice(1, 3);
  const mainImage = main?.image || props.backgroundImage;
  const card = props.offerCard;
  if (!mainImage) return null;
  return (
    <section className="w-full bg-[#F4EFE8] py-4 md:py-6">
      <div className="mx-auto max-w-[1425px] px-4 md:px-6">
        <div className="grid gap-3 lg:grid-cols-[1.95fr_1fr]">
          <div className="relative min-h-[420px] overflow-hidden bg-[#E7DED2] lg:min-h-[620px]">
            <img src={mainImage} alt={main?.alt || main?.title || props.title} loading="eager" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(20,16,12,0.28)_0%,rgba(20,16,12,0.02)_38%,rgba(20,16,12,0.18)_100%)]" />
            <div className="absolute inset-x-0 top-0 p-6 text-start text-white md:p-10">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/85">
                {main?.eyebrow || 'Best sellers'}
              </p>
              <h1 className="mt-2 max-w-lg font-heading text-[34px] font-semibold leading-[1.05] tracking-tight md:text-[46px]">
                {main?.title || props.title}
              </h1>
            </div>
            {card ? (
              <Link
                to={card.link || '/shop'}
                className="absolute bottom-5 start-5 block w-[210px] bg-white p-2.5 text-start text-[#171717] shadow-[0_20px_50px_-28px_rgba(0,0,0,0.45)] md:bottom-8 md:start-8 md:w-[250px] md:p-3"
              >
                {card.image ? (
                  <img src={card.image} alt={card.title || ''} className="aspect-[4/5] w-full object-cover" loading="lazy" />
                ) : null}
                <p className="mt-2 line-clamp-2 font-heading text-[15px] font-semibold leading-5 md:text-base">
                  {card.title}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[#6B5B4F]">{card.price}</span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] underline underline-offset-4">Shop now</span>
                </div>
              </Link>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2">
            {sides.map((slide, index) => (
              <Link
                key={`${slide.title || 'side'}-${index}`}
                to={slide.ctaLink || '/shop'}
                className="group relative min-h-[190px] overflow-hidden bg-[#E7DED2] lg:min-h-0"
              >
                {slide.image ? (
                  <img
                    src={slide.image}
                    alt={slide.alt || slide.title || ''}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                ) : null}
                <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgba(0,0,0,0.42)_100%)]" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-start text-white md:p-6">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/80">
                    {slide.eyebrow || 'Collection'}
                  </p>
                  <h2 className="mt-1 font-heading text-[18px] font-semibold uppercase leading-tight md:text-[22px]">
                    {slide.title}
                  </h2>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

const EasyOrdersImageBanner: React.FC<HeroVariantProps> = (props) => {
  const image = props.backgroundImage || props.slides?.[0]?.image || '';
  if (!image) return null;
  return (
    <section className="w-full bg-white">
      <h1 className="sr-only">{props.title}</h1>
      <div className="mx-auto max-w-[1140px]">
        <Link to={props.primaryHref || '/shop'} className="block">
          <img
            src={image}
            alt={props.title || props.slides?.[0]?.alt || ''}
            loading="eager"
            width={1140}
            height={641}
            {...({ fetchpriority: 'high' } as Record<string, string>)}
            className="block h-auto w-full"
          />
        </Link>
      </div>
    </section>
  );
};

export * from './hero-banner';

export const HeroBanner: React.FC<HeroBannerProps> = ({ section, settings }) => {
  const { variant, props } = useHeroBannerController(section, settings);

  if (variant === 'legacy-image-slider') return <LegacyImageSliderHero {...props} />;
  if (variant === 'drop-board') return <DropBoardHero {...props} />;
  if (variant === 'layered-parallax-sky') return <LayeredParallaxSkyHero {...props} />;
  if (variant === 'cinematic-plinth') return <CinematicPlinthHero {...props} />;
  if (variant === 'speed-banner') return <SpeedBannerHero {...props} />;
  if (variant === 'split-panel' || variant === 'playful-split' || variant === 'travel-dashboard') return <SplitPanelHero {...props} />;
  if (variant === 'fashion-billboard') return <FashionBillboardHero {...props} />;
  if (variant === 'easyorders-masonry') return <EasyOrdersMasonryHero {...props} />;
  if (variant === 'dawn-image-banner' || variant === 'full-bleed') return <DawnImageBanner {...props} />;
  if (variant === 'shofy-banner') return <ShofyBannerHero {...props} />;
  if (variant === 'marketplace-slider') return <MarketplaceSliderHero {...props} />;
  if (variant === 'baby-shop-banner') return <BabyShopBanner {...props} />;
  if (variant === 'woodmart-organic-slider') return <WoodMartOrganicHero {...props} />;
  if (variant === 'impact-sound-slider') return <ImpactSoundHero {...props} />;
  if (variant === 'easyorders-image-banner') return <EasyOrdersImageBanner {...props} />;
  if (variant === 'hyper-editorial') return <HyperEditorialHero {...props} />;
  if (variant === 'style-ledger') return <StyleLedgerHero {...props} />;
  if (variant === 'graceful-banner') return <GracefulBannerHero {...props} />;
  if (variant === 'retail-command') return <RetailCommandHero {...props} />;
  if (variant === 'runway-grid') return <RunwayGridHero {...props} />;
  if (variant === 'wardrobe-planner') return <WardrobePlannerHero {...props} />;
  if (variant === 'modest-cascade') return <ModestCascadeHero {...props} />;
  if (variant === 'soft-showcase' || variant === 'warm-cozy') return <SoftShowcaseHero {...props} />;
  if (variant === 'boutique-muse' || variant === 'luxury-minimal') return <BoutiqueMuseHero {...props} />;
  if (variant === 'retail-direct-banner') return <RetailDirectBannerHero {...props} />;
  if (variant === 'scent-portrait') return <ScentPortraitHero {...props} />;
  if (variant === 'nature-breeze' || variant === 'organic-bloom') return <NatureBreezeHero {...props} />;
  if (variant === 'elessi-bag-hero') return <ElessiBagHero {...props} />;
  if (variant === 'elessi-spotlight') return <ElessiSpotlightHero {...props} />;
  if (variant === 'elessi-dual-merch') return <ElessiDualMerchHero {...props} />;
  if (variant === 'elessi-promo-cascade') return <ElessiPromoCascadeHero {...props} />;
  if (variant === 'elessi-utility-stage') return <ElessiUtilityStageHero {...props} />;
  if (variant === 'elessi-soft-departments') return <ElessiSoftDepartmentsHero {...props} />;
  if (variant === 'elessi-organic-harvest') return <ElessiOrganicHarvestHero {...props} />;
  if (variant === 'butcher-counter') return <ButcherCounterHero {...props} />;
  if (variant === 'butcher-atelier') return <ButcherAtelierHero {...props} />;
  if (variant === 'farmison-banner') return <FarmisonButcherHero {...props} />;
  if (variant === 'elessi-plant-slider') return <ElessiPlantSliderHero {...props} />;
  if (variant === 'elessi-bike-hero') return <ElessiBikeHero {...props} />;
  if (variant === 'elessi-digital-launch' || variant === 'neon-dark' || variant === 'cyber-glitch') return <ElessiDigitalLaunchHero {...props} />;
  if (variant === 'elessi-beauty-ritual') return <ElessiBeautyRitualHero {...props} />;
  if (variant === 'elessi-garage-command') return <ElessiGarageCommandHero {...props} />;
  if (variant === 'elessi-jewel-salon') return <ElessiJewelSalonHero {...props} />;
  if (variant === 'elessi-pet-sunroom') return <ElessiPetSunroomHero {...props} />;
  if (variant === 'grooming-hero') return <GroomingProHero {...props} />;
  if (variant === 'dental-precision-hero') return <DentalPrecisionHero {...props} />;
  if (variant === 'skill-lab-motion' || variant === 'academy-motion') return <SkillLabAcademyHero {...props} />;
  if (variant === 'academy-3d-wave') {
    return <Academy3DWaveHero {...props} />;
  }
  if (variant === 'centered') return <CenteredHero {...props} />;

  return <CenteredHero {...props} />;
};

export default HeroBanner;
