import React from 'react';
import { Link, type Location } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';
import StorefrontProductImage from '../../components/StorefrontProductImage';
import {
  isFeminineTheme,
  resolveCampaignStackImage,
  resolveOfferSignals,
  type OfferCard,
} from './types';

export interface CampaignStackViewProps {
  cards: OfferCard[];
  location: Location;
  themeId?: string;
}

export const CampaignStackView: React.FC<CampaignStackViewProps> = ({
  cards,
  location,
  themeId,
}) => {
  const isDarkTheme = Boolean(
    themeId?.startsWith('tpl-06') ||
    themeId?.includes('noir') ||
    themeId?.includes('butcher')
  );

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.26fr)_minmax(18rem,0.74fr)]">
      {cards[0] ? (() => {
        const card = cards[0];
        const href = buildStorefrontPath(
          location.pathname,
          card.link.startsWith('/') ? card.link : `/${card.link}`,
          location.search,
        );
        const signals = resolveOfferSignals(card, 0, themeId).slice(0, 3);
        const image = resolveCampaignStackImage(card, 0);

        return (
          <Link
            to={href}
            className={`group grid min-h-[28rem] overflow-hidden rounded-xl border text-start transition-all duration-300 hover:-translate-y-0.5 md:grid-cols-[minmax(0,0.92fr)_minmax(20rem,1.08fr)] ${
              isDarkTheme
                ? 'border-[#37312c] bg-[#12100e] text-[#f4ead8] hover:border-[#8b6b3e]/60 hover:shadow-[0_24px_70px_rgba(0,0,0,0.85)]'
                : 'border-[#ead8c9] bg-[#fffaf4] shadow-[0_28px_86px_-66px_rgba(47,37,29,0.38)] hover:border-[#cfaa72]'
            }`}
          >
            <div className="flex min-w-0 flex-col justify-between gap-8 p-5 md:p-7">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span
                    className={`inline-flex rounded-full px-3 py-1.5 text-[11px] font-black ${
                      isDarkTheme
                        ? 'border border-[#8b6b3e]/40 bg-[#080706]/85 text-[#d7b674]'
                        : 'bg-[#183f31] text-[#fff8ee]'
                    }`}
                  >
                    {card.stat || card.label || 'عرض اليوم'}
                  </span>
                  {card.label ? (
                    <span
                      className={`text-xs font-bold ${
                        isDarkTheme ? 'text-[#d7b674]' : 'text-[#8a6a3c]'
                      }`}
                    >
                      {card.label}
                    </span>
                  ) : null}
                </div>
                <h3
                  className={`max-w-[16ch] font-heading text-3xl font-black leading-tight md:text-[2.85rem] ${
                    isDarkTheme ? 'text-[#fff7e8]' : 'text-[#1f1916]'
                  }`}
                >
                  {card.title}
                </h3>
                <p
                  className={`max-w-xl text-sm leading-7 md:text-[15px] ${
                    isDarkTheme ? 'text-[#b7ab9c]' : 'text-[#6d5f55]'
                  }`}
                >
                  {card.subtitle}
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {signals.map((signal) => (
                    <span
                      key={`${card.title}-${signal}`}
                      className={`inline-flex rounded-full px-3 py-1 text-[11px] font-bold ${
                        isDarkTheme
                          ? 'border border-[#8b6b3e]/30 bg-[#181311] text-[#d7b674]'
                          : 'border border-[#e2cbb3] bg-white/86 text-[#2d241f]'
                      }`}
                    >
                      {signal}
                    </span>
                  ))}
                </div>
                <div
                  className={`inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-black text-white transition-colors ${
                    isDarkTheme
                      ? 'border border-[#8f1d2b] bg-[#5f1118] text-[#fff4dc] hover:bg-[#8f1d2b]'
                      : 'bg-[#79b900] hover:bg-[#6aa300]'
                  }`}
                >
                  {card.ctaText || 'اطلب الآن'}
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/18 transition-transform duration-300 group-hover:-translate-x-1"
                  >
                    ←
                  </span>
                </div>
              </div>
            </div>

            <div
              className={`relative min-h-[18rem] overflow-hidden md:min-h-full ${
                isDarkTheme ? 'bg-[#080706]' : 'bg-[#efe5db]'
              }`}
            >
              <StorefrontProductImage
                candidates={[image]}
                alt={card.title}
                loading="lazy"
                fetchpriority="low"
                deferUntilVisible
                deferRootMargin="700px 0px"
                requestedWidth={720}
                imageQuality={72}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
              />
              <div
                className={`absolute inset-0 ${
                  isDarkTheme
                    ? 'bg-[linear-gradient(90deg,rgba(8,7,6,0.1),rgba(8,7,6,0.45))]'
                    : 'bg-[linear-gradient(90deg,rgba(31,25,22,0.02),rgba(31,25,22,0.18))]'
                }`}
              />
              <div
                className={`absolute bottom-4 right-4 rounded-full px-3 py-1.5 text-xs font-black shadow-lg ${
                  isDarkTheme
                    ? 'border border-[#8b6b3e]/40 bg-[#080706]/90 text-[#d7b674]'
                    : 'bg-white/90 text-[#1f1916]'
                }`}
              >
                {card.label || 'جاهز للطلب'}
              </div>
            </div>
          </Link>
        );
      })() : null}

      <div className="grid gap-3">
        {cards.slice(1).map((card, index) => {
          const cardIndex = index + 1;
          const href = buildStorefrontPath(
            location.pathname,
            card.link.startsWith('/') ? card.link : `/${card.link}`,
            location.search,
          );
          const signals = resolveOfferSignals(card, cardIndex, themeId).slice(0, 2);
          const image = resolveCampaignStackImage(card, cardIndex);

          return (
            <Link
              key={`${card.title}-${cardIndex}`}
              to={href}
              className={`group grid min-h-[14rem] overflow-hidden rounded-xl border text-start transition-all duration-300 hover:-translate-y-0.5 sm:grid-cols-[minmax(0,1fr)_11.25rem] ${
                isDarkTheme
                  ? 'border-[#37312c] bg-[#12100e] text-[#f4ead8] hover:border-[#8b6b3e]/60 hover:shadow-[0_20px_60px_rgba(0,0,0,0.8)]'
                  : 'border-[#ead8c9] bg-white shadow-[0_22px_62px_-54px_rgba(47,37,29,0.3)] hover:border-[#cfaa72]'
              }`}
            >
              <div className="flex min-w-0 flex-col justify-between gap-4 p-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full px-3 py-1 text-[11px] font-black ${
                        isDarkTheme
                          ? 'border border-[#8b6b3e]/40 bg-[#080706]/85 text-[#d7b674]'
                          : 'bg-[#f4eee7] text-[#7d6146]'
                      }`}
                    >
                      {card.stat || card.label || `اختيار ${cardIndex + 1}`}
                    </span>
                    {card.label ? (
                      <span
                        className={`text-[11px] font-bold ${
                          isDarkTheme ? 'text-[#d7b674]' : 'text-[#8a6a3c]'
                        }`}
                      >
                        {card.label}
                      </span>
                    ) : null}
                  </div>
                  <h3
                    className={`font-heading text-[1.45rem] font-black leading-tight ${
                      isDarkTheme ? 'text-[#fff7e8]' : 'text-[#1f1916]'
                    }`}
                  >
                    {card.title}
                  </h3>
                  <p
                    className={`line-clamp-2 text-xs leading-6 ${
                      isDarkTheme ? 'text-[#b7ab9c]' : 'text-[#74665f]'
                    }`}
                  >
                    {card.subtitle}
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {signals.map((signal) => (
                      <span
                        key={`${card.title}-${signal}`}
                        className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${
                          isDarkTheme
                            ? 'border border-[#8b6b3e]/30 bg-[#181311] text-[#d7b674]'
                            : 'border border-[#ead8c9] bg-[#fffaf4] text-[#3a2d25]'
                        }`}
                      >
                        {signal}
                      </span>
                    ))}
                  </div>
                  <div
                    className={`inline-flex items-center gap-2 text-sm font-black ${
                      isDarkTheme
                        ? 'text-[#d7b674] group-hover:text-[#fff7e8]'
                        : 'text-[#183f31]'
                    }`}
                  >
                    {card.ctaText ||
                      (isFeminineTheme(themeId)
                        ? 'شاهدي الاختيارات'
                        : 'شاهد الاختيارات')}
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition-transform duration-300 group-hover:-translate-x-1 ${
                        isDarkTheme
                          ? 'border-[#8b6b3e]/40 bg-[#181311] text-[#d7b674]'
                          : 'border-[#cdb79f] bg-[#fffaf4]'
                      }`}
                    >
                      ←
                    </span>
                  </div>
                </div>
              </div>

              <div
                className={`relative min-h-[12rem] overflow-hidden sm:min-h-full ${
                  isDarkTheme ? 'bg-[#080706]' : 'bg-[#f2e9df]'
                }`}
              >
                <StorefrontProductImage
                  candidates={[image]}
                  alt={card.title}
                  loading="lazy"
                  fetchpriority="low"
                  deferUntilVisible
                  deferRootMargin="700px 0px"
                  requestedWidth={360}
                  imageQuality={72}
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                />
                <div
                  className={`absolute inset-x-0 bottom-0 h-20 ${
                    isDarkTheme
                      ? 'bg-[linear-gradient(180deg,transparent,rgba(8,7,6,0.5))]'
                      : 'bg-[linear-gradient(180deg,rgba(255,255,255,0),rgba(31,25,22,0.2))]'
                  }`}
                />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

export default CampaignStackView;
