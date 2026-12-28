import React from 'react';
import { useCartStore } from '../../store/useCartStore';
import { getCartItemPricing } from '../../utils/cartQuantityOffers';
import { RUFF_PRODUCTS, formatRuffPrice } from './ruffData';
import { RuffLink, RuffProductCard, RuffSectionHeading, useRuffEnglishLocale } from './RuffShared';
import './ruff.css';

const RECOMMENDED = ['no-pull-dog-harness', 'polka-dot-leash', 'cat-harness-leash-set', 'bolster-dog-bed']
  .map((slug) => RUFF_PRODUCTS.find((product) => product.slug === slug))
  .filter(Boolean) as typeof RUFF_PRODUCTS;

export const RuffCart: React.FC = () => {
  useRuffEnglishLocale();
  const items = useCartStore((state) => state.items);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const subtotal = useCartStore((state) => state.getSubtotal());

  return (
    <div className="ruff-cart">
      <div className="ruff-container">
        <h1 className="ruff-cart__title">Cart</h1>

        {items.length === 0 ? (
          <div className="ruff-cart__empty">
            <p>
              Your cart is currently empty.
              <br />
              Add your favorite items to your cart.
            </p>
            <RuffLink to="/shop?catalog=1" className="ruff-button ruff-button--primary">
              Start Shopping
            </RuffLink>
          </div>
        ) : (
          <div className="ruff-cart__layout">
            <div className="ruff-cart__items">
              {items.map((item) => (
                <div className="ruff-cart__item" key={item.id}>
                  <img src={item.imageUrl || RUFF_PRODUCTS[0].images[0]} alt={item.name} />
                  <div className="ruff-cart__item-info">
                    <h2>{item.name}</h2>
                    {item.attributes?.Size ? <p>Size: {item.attributes.Size}</p> : null}
                    <p className="ruff-cart__item-price">{formatRuffPrice(getCartItemPricing(item, items).effectiveUnitPrice)}</p>
                  </div>
                  <div className="ruff-cart__item-qty">
                    <button type="button" onClick={() => updateQuantity(item.id, Math.max(1, item.quantity - 1))} aria-label="Decrease quantity">−</button>
                    <span>{item.quantity}</span>
                    <button type="button" onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label="Increase quantity">+</button>
                  </div>
                  <button type="button" className="ruff-cart__remove" onClick={() => removeItem(item.id)}>
                    Remove
                  </button>
                </div>
              ))}
              <div className="ruff-cart__continue">
                <RuffLink to="/shop?catalog=1" className="ruff-button ruff-button--primary">
                  Continue Shopping
                </RuffLink>
              </div>
            </div>

            <aside className="ruff-cart__summary">
              <h2>Order Summary</h2>
              <div className="ruff-cart__summary-row">
                <span>Subtotal</span>
                <span>{formatRuffPrice(subtotal)}</span>
              </div>
              <div className="ruff-cart__summary-row">
                <span>Shipping</span>
                <span>Calculated at checkout</span>
              </div>
              <div className="ruff-cart__summary-row ruff-cart__summary-total">
                <span>Total</span>
                <span>{formatRuffPrice(subtotal)}</span>
              </div>
              <RuffLink to="/checkout" className="ruff-button ruff-button--primary ruff-cart__checkout">
                Checkout
              </RuffLink>
            </aside>
          </div>
        )}

        <div className="ruff-cart__recommended">
          <RuffSectionHeading accent="Favorite">Find your next </RuffSectionHeading>
          <div className="ruff-cart__recommended-grid">
            {RECOMMENDED.map((product) => (
              <RuffProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RuffCart;
