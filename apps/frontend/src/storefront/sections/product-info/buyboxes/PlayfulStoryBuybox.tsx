import React from 'react';
import type { ProductInfoController } from '../productInfoTypes';
import PlayfulStory from '../components/PlayfulStory';
import ProductDescription from '../components/ProductDescription';

export interface PlayfulStoryBuyboxProps {
  ctrl: ProductInfoController;
}

export const PlayfulStoryBuybox: React.FC<PlayfulStoryBuyboxProps> = ({ ctrl }) => {
  const {
    product,
    displayPrice,
    originalPrice,
    commonVariantSelector,
    commonActions,
    mergedInlinePdpQuickOrder,
    safeDescription,
    prefersArabicCopy,
  } = ctrl;

  return (
    <section className="w-full py-4 px-1">
      <PlayfulStory
        header={
          <div className="space-y-2">
            <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-primary">
              {product.category?.name || 'مستلزمات البيبي'}
            </span>
            <h1 className="font-heading text-3xl font-black tracking-tight text-foreground md:text-5xl">
              {product.name}
            </h1>
          </div>
        }
        price={
          <div className="flex items-center gap-4">
            <span className="text-4xl font-black text-primary">{displayPrice}</span>
            {originalPrice && (
              <span className="text-xl font-bold text-muted-foreground line-through opacity-40">
                {originalPrice}
              </span>
            )}
          </div>
        }
        variants={commonVariantSelector}
        description={
          <div className="space-y-6">
            <div className="prose prose-sm dark:prose-invert">
              <ProductDescription
                safeDescription={safeDescription}
                emptyText={
                  prefersArabicCopy
                    ? 'لا يوجد وصف تفصيلي لهذا المنتج حتى الآن.'
                    : 'No description is available for this product yet.'
                }
              />
            </div>
            {mergedInlinePdpQuickOrder}
          </div>
        }
        actions={commonActions}
        storyLabel={prefersArabicCopy ? 'تفاصيل المنتج' : 'The Story'}
      />
    </section>
  );
};

export default PlayfulStoryBuybox;
