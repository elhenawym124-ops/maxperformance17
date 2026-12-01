import React from 'react';
import { CatalogSortValue, applyCatalogFilters } from '../../utils/catalogFilters';
import { ShopCommandBarController } from './useShopCommandBarController';

export const ButcherCutConsoleVariant: React.FC<{ ctrl: ShopCommandBarController }> = ({ ctrl }) => {
  const {
    hideHeader,
    stickyLabel,
    title,
    subtitle,
    isLoading,
    pagination,
    resultsLabel,
    activeCategoryLabel,
    selectedSortLabel,
    hideSearch,
    handleSearchSubmit,
    searchInputId,
    searchPlaceholder,
    searchValue,
    setSearchValue,
    sortSelectId,
    selectedSort,
    handleSortChange,
    sortOptions,
    hasActiveControls,
    handleClearFilters,
    clearButtonText,
    prefersArabicCopy,
    hideDesktopCategoryChips,
    selectedCategory,
    handleCategorySelect,
    allCategoriesLabel,
    visibleCategories,
    searchParams,
    setSearchParams,
    theme,
  } = ctrl;

  const bgToken = theme?.tokens?.colors?.background || '';
  const isLight = Boolean(
    bgToken.includes('100%') ||
      bgToken.includes('98%') ||
      bgToken.includes('95%') ||
      bgToken === '0 0% 100%',
  );

  const handleQuickTagClick = (keyword: string) => {
    if (searchValue === keyword) {
      setSearchValue('');
      setSearchParams(
        applyCatalogFilters(searchParams, {
          searchTerm: null,
        }),
      );
    } else {
      setSearchValue(keyword);
      setSearchParams(
        applyCatalogFilters(searchParams, {
          searchTerm: keyword,
        }),
      );
    }
  };

  if (isLight) {
    return (
      <section className="mx-auto max-w-[1440px] px-6 py-6 md:px-10">
        <div className="border border-[#e2ddd2] bg-[#f8f5ef] text-[#1c1c1c]">
          <div className="grid gap-0 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
            {!hideHeader ? (
              <div className="border-b border-[#e2ddd2] px-5 py-6 md:px-6 lg:border-b-0 lg:border-e">
                <span className="inline-flex border border-[#4a5338]/30 bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-[#4a5338]">
                  {stickyLabel}
                </span>
                <h2 className="mt-4 font-heading text-2xl font-bold leading-tight text-[#1c1c1c] md:text-[34px]">
                  {title}
                </h2>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#524e48]">
                  {subtitle}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="bg-[#4a5338] px-3 py-1.5 text-xs font-bold text-white tabular-nums">
                    {isLoading ? '...' : pagination.total} {resultsLabel}
                  </span>
                  <span className="border border-[#d8d2c6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1c1c1c]">
                    {activeCategoryLabel}
                  </span>
                  {selectedSortLabel ? (
                    <span className="border border-[#d8d2c6] bg-white px-3 py-1.5 text-xs font-semibold text-[#6e6a64]">
                      {selectedSortLabel}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="px-5 py-6 md:px-6">
              {!hideSearch ? (
                <form onSubmit={handleSearchSubmit} className="grid gap-2.5 md:grid-cols-[minmax(0,1fr)_13rem_auto]">
                  <label htmlFor={searchInputId} className="sr-only">
                    {searchPlaceholder}
                  </label>
                  <input
                    id={searchInputId}
                    type="search"
                    value={searchValue}
                    onChange={(event) => setSearchValue(event.target.value)}
                    placeholder={searchPlaceholder}
                    className="h-11 border border-[#d6d0c4] bg-white px-4 text-sm font-medium text-[#1c1c1c] outline-none transition-colors placeholder:text-[#8c867c] focus:border-[#4a5338]"
                  />
                  <select
                    id={sortSelectId}
                    value={selectedSort}
                    onChange={(event) => handleSortChange(event.target.value as CatalogSortValue)}
                    className="h-11 border border-[#d6d0c4] bg-white px-4 text-sm font-semibold text-[#1c1c1c] outline-none transition-colors focus:border-[#4a5338]"
                  >
                    {sortOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {hasActiveControls ? (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="inline-flex h-11 items-center justify-center border border-[#d6d0c4] bg-white px-5 text-xs font-bold uppercase tracking-wider text-[#524e48] transition-colors hover:border-[#4a5338] hover:text-[#1c1c1c]"
                    >
                      {clearButtonText}
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="inline-flex h-11 items-center justify-center bg-[#4a5338] px-6 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#586344]"
                    >
                      {prefersArabicCopy ? 'طبّق' : 'Apply'}
                    </button>
                  )}
                </form>
              ) : null}

              {!hideDesktopCategoryChips ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleCategorySelect(null)}
                    className={`border px-3.5 py-2 text-xs font-bold transition-colors ${
                      selectedCategory === 'all'
                        ? 'border-[#4a5338] bg-[#4a5338] text-white'
                        : 'border-[#d8d2c6] bg-white text-[#3d3a35] hover:border-[#4a5338]'
                    }`}
                  >
                    {allCategoriesLabel}
                  </button>
                  {visibleCategories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => handleCategorySelect(category.id)}
                      className={`border px-3.5 py-2 text-xs font-bold transition-colors ${
                        selectedCategory === category.id
                          ? 'border-[#4a5338] bg-[#4a5338] text-white'
                          : 'border-[#d8d2c6] bg-white text-[#3d3a35] hover:border-[#4a5338]'
                      }`}
                    >
                      {category.name}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[#e2ddd2] pt-3 text-xs">
                <span className="me-1 text-[11px] font-bold text-[#7c766c]">
                  {prefersArabicCopy ? 'طريقة الطبخ والتحضير:' : 'Prep Style:'}
                </span>
                {[
                  { label: prefersArabicCopy ? '🔥 ريش ومشويات' : '🔥 Grill & BBQ', keyword: prefersArabicCopy ? 'شواء' : 'Grill' },
                  { label: prefersArabicCopy ? '🥘 كباب حلة وطواجن' : '🥘 Stew & Cubes', keyword: prefersArabicCopy ? 'مكعبات' : 'Cubes' },
                  { label: prefersArabicCopy ? '🔪 مفروم وكفتة' : '🔪 Minced & Kofta', keyword: prefersArabicCopy ? 'مفروم' : 'Minced' },
                  { label: prefersArabicCopy ? '🌭 سجق بلدي' : '🌭 Baladi Sausage', keyword: prefersArabicCopy ? 'سجق' : 'Sausage' },
                  { label: prefersArabicCopy ? '🥩 قطعيات بقري بلدي' : '🥩 Prime Beef', keyword: prefersArabicCopy ? 'بقري' : 'Beef' },
                  { label: prefersArabicCopy ? '🐑 ضأن ولحم غنم' : '🐑 Lamb & Chops', keyword: prefersArabicCopy ? 'ضأن' : 'Lamb' },
                ].map((tag) => (
                  <button
                    key={tag.keyword}
                    type="button"
                    onClick={() => handleQuickTagClick(tag.keyword)}
                    className={`rounded-none border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      searchValue === tag.keyword
                        ? 'border-[#4a5338] bg-[#4a5338] text-white'
                        : 'border-[#ddd7ca] bg-white text-[#4f4b45] hover:border-[#4a5338] hover:text-[#1c1c1c]'
                    }`}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mb-8 overflow-hidden border border-[#37312c] bg-[#0b0908] text-[#f4ead8] shadow-[0_28px_80px_-64px_rgba(0,0,0,0.84)]">
      <div className="grid gap-0 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        {!hideHeader ? (
          <div className="border-b border-[#37312c] px-5 py-6 md:px-6 lg:border-b-0 lg:border-s">
            <span className="inline-flex border border-[#8b6b3e] bg-[#15110f] px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.28em] text-[#d7b674]">
              {stickyLabel}
            </span>
            <h2 className="mt-5 font-heading text-[2rem] font-black leading-tight text-[#fff7e8] md:text-[2.85rem]">
              {title}
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-[#b7ab9c]">
              {subtitle}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="border border-[#8f1d2b] bg-[#5f1118] px-3 py-2 text-xs font-black text-[#fff4dc] tabular-nums font-mono">
                {isLoading ? '...' : pagination.total} {resultsLabel}
              </span>
              <span className="border border-[#37312c] bg-[#15110f] px-3 py-2 text-xs font-bold text-[#d6cbbb]">
                {activeCategoryLabel}
              </span>
              {selectedSortLabel ? (
                <span className="border border-[#37312c] bg-[#15110f] px-3 py-2 text-xs font-bold text-[#d7b674]">
                  {selectedSortLabel}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="px-5 py-6 md:px-6">
          {!hideSearch ? (
            <form onSubmit={handleSearchSubmit} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_13rem_auto]">
              <label htmlFor={searchInputId} className="sr-only">
                {searchPlaceholder}
              </label>
              <input
                id={searchInputId}
                type="search"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder={searchPlaceholder}
                className="h-12 border border-[#4a4138] bg-[#15110f] px-4 text-sm font-bold text-[#fff7e8] outline-none transition-colors placeholder:text-[#81756b] focus:border-[#b99154]"
              />
              <select
                id={sortSelectId}
                value={selectedSort}
                onChange={(event) => handleSortChange(event.target.value as CatalogSortValue)}
                className="h-12 border border-[#4a4138] bg-[#15110f] px-4 text-sm font-bold text-[#fff7e8] outline-none transition-colors focus:border-[#b99154]"
              >
                {sortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {hasActiveControls ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex h-12 items-center justify-center border border-[#4a4138] bg-[#0b0908] px-5 text-sm font-black text-[#d6cbbb] transition-colors hover:border-[#b99154] hover:text-[#fff7e8]"
                >
                  {clearButtonText}
                </button>
              ) : (
                <button
                  type="submit"
                  className="inline-flex h-12 items-center justify-center border border-[#8f1d2b] bg-[#7a131d] px-5 text-sm font-black text-[#fff4dc] transition-colors hover:bg-[#9a1d2a]"
                >
                  {prefersArabicCopy ? 'طبّق' : 'Apply'}
                </button>
              )}
            </form>
          ) : null}

          {!hideDesktopCategoryChips ? (
            <div className="mt-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => handleCategorySelect(null)}
                className={`shrink-0 border px-4 py-2 text-sm font-black transition-colors ${
                  selectedCategory === 'all'
                    ? 'border-[#8f1d2b] bg-[#5f1118] text-[#fff4dc]'
                    : 'border-[#37312c] bg-[#15110f] text-[#b7ab9c] hover:border-[#8b6b3e] hover:text-[#fff7e8]'
                }`}
              >
                {allCategoriesLabel}
              </button>
              {visibleCategories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => handleCategorySelect(category.id)}
                  className={`shrink-0 border px-4 py-2 text-sm font-black transition-colors ${
                    selectedCategory === category.id
                      ? 'border-[#b99154] bg-[#d7b674] text-[#120d0b]'
                      : 'border-[#37312c] bg-[#15110f] text-[#b7ab9c] hover:border-[#8b6b3e] hover:text-[#fff7e8]'
                  }`}
                >
                  {category.name}
                </button>
              ))}
            </div>
          ) : null}

          {/* Quick Cooking & Cut Filters */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[#37312c]/60 pt-3 text-xs">
            <span className="text-[11px] font-bold text-[#8b6b3e] me-1">
              {prefersArabicCopy ? 'طريقة الطبخ والتحضير:' : 'Prep Style:'}
            </span>
            {[
              { label: prefersArabicCopy ? '🔥 ريش ومشويات' : '🔥 Grill & BBQ', keyword: prefersArabicCopy ? 'شواء' : 'Grill' },
              { label: prefersArabicCopy ? '🥘 كباب حلة وطواجن' : '🥘 Stew & Cubes', keyword: prefersArabicCopy ? 'مكعبات' : 'Cubes' },
              { label: prefersArabicCopy ? '🔪 مفروم وكفتة' : '🔪 Minced & Kofta', keyword: prefersArabicCopy ? 'مفروم' : 'Minced' },
              { label: prefersArabicCopy ? '🌭 سجق بلدي' : '🌭 Baladi Sausage', keyword: prefersArabicCopy ? 'سجق' : 'Sausage' },
              { label: prefersArabicCopy ? '🥩 قطعيات بقري بلدي' : '🥩 Prime Beef', keyword: prefersArabicCopy ? 'بقري' : 'Beef' },
              { label: prefersArabicCopy ? '🐑 ضأن ولحم غنم' : '🐑 Lamb & Chops', keyword: prefersArabicCopy ? 'ضأن' : 'Lamb' },
            ].map((tag) => (
              <button
                key={tag.keyword}
                type="button"
                onClick={() => handleQuickTagClick(tag.keyword)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all ${
                  searchValue === tag.keyword
                    ? 'border-[#c5a059] bg-[#c5a059] text-[#120d0b] shadow-[0_2px_10px_rgba(197,160,89,0.3)]'
                    : 'border-[#37312c] bg-[#1a1412] text-[#d6cbbb] hover:border-[#c5a059]/60 hover:text-[#fff7e8]'
                }`}
              >
                {tag.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
