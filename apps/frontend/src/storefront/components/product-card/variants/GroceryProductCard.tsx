import React from 'react';
import { ShoppingCart, Plus, Minus, Eye, Heart } from 'lucide-react';
import StorefrontProductImage from '../../StorefrontProductImage';
import { ProductCardController } from '../productCardTypes';
import { useCartStore } from '../../../../store/useCartStore';

/**
 * Grocery Product Card with direct stepper:
 * Specially designed for supermarket / grocery stores (Souq, Makhzan).
 * Allows rapid quantity adjustment directly on the card without forcing PDP navigation.
 */
export const GroceryProductCard: React.FC<{ ctrl: ProductCardController }> = ({ ctrl }) => {
  const {
    CardShell,
    name,
    imageCandidates,
    renderImageFallback,
    formattedPrice,
    formattedComparePrice,
    discountPercentage,
    handleAddToCart,
    handleQuickView,
    handleWishlist,
    isWishlisted,
    finalWishlistLabel,
    detailLabel,
    actionLabel,
    product,
  } = ctrl;

  const items = useCartStore((s) => s.items);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);

  // Check if this product is already in cart
  const cartItem = items.find((i) => i.productId === product.id);
  const quantityInCart = cartItem ? cartItem.quantity : 0;

  const handleIncrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (cartItem) {
      updateQuantity(cartItem.id, cartItem.quantity + 1);
    } else {
      handleAddToCart(e);
    }
  };

  const handleDecrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (cartItem) {
      if (cartItem.quantity > 1) {
        updateQuantity(cartItem.id, cartItem.quantity - 1);
      } else {
        removeItem(cartItem.id);
      }
    }
  };

  return (
    <CardShell className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs transition-all hover:border-amber-400 hover:shadow-md">
      {/* Product Image & Badges */}
      <div className="relative mb-2.5 overflow-hidden rounded-lg bg-amber-50/20 p-2">
        <div className="aspect-square w-full">
          <StorefrontProductImage
            candidates={imageCandidates}
            alt={name}
            loading="lazy"
            className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
            fallback={renderImageFallback()}
          />
        </div>

        {discountPercentage ? (
          <span className="absolute start-2 top-2 rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
            وفر {discountPercentage}%
          </span>
        ) : null}

        <div className="absolute end-2 top-2 flex flex-col gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <button
            type="button"
            onClick={handleQuickView}
            aria-label={detailLabel}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-slate-700 shadow hover:bg-amber-500 hover:text-white"
          >
            <Eye size={12} />
          </button>
        </div>
      </div>

      {/* Details */}
      <div className="flex min-w-0 flex-1 flex-col text-start">
        <h3 className="line-clamp-2 text-[13.5px] font-bold leading-snug text-slate-900 group-hover:text-amber-800">
          {name}
        </h3>

        {/* Pricing & Stepper Row */}
        <div className="mt-auto pt-2.5 flex items-end justify-between gap-2">
          <div>
            {formattedComparePrice ? (
              <span className="block text-[11px] font-medium text-slate-400 line-through">
                {formattedComparePrice}
              </span>
            ) : null}
            <span className="text-[15px] font-extrabold text-red-600">
              {formattedPrice}
            </span>
          </div>

          {quantityInCart > 0 ? (
            <div className="inline-flex items-center rounded-lg border border-amber-500 bg-amber-50 font-bold text-amber-900 shadow-xs">
              <button
                type="button"
                onClick={handleDecrement}
                className="inline-flex h-7 w-7 items-center justify-center hover:bg-amber-200 text-amber-900 rounded-s-lg"
                aria-label="تقليل الكمية"
              >
                <Minus size={12} />
              </button>
              <span className="px-2 text-xs font-black">{quantityInCart}</span>
              <button
                type="button"
                onClick={handleIncrement}
                className="inline-flex h-7 w-7 items-center justify-center hover:bg-amber-200 text-amber-900 rounded-e-lg"
                aria-label="زيادة الكمية"
              >
                <Plus size={12} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleAddToCart}
              aria-label={actionLabel}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-amber-600 active:scale-95"
            >
              <Plus size={13} strokeWidth={3} />
              <span>أضف</span>
            </button>
          )}
        </div>
      </div>
    </CardShell>
  );
};

export default GroceryProductCard;
