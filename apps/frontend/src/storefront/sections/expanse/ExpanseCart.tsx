import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCartStore } from '../../store/useCartStore';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontLocale } from '../../i18n/useStorefrontLocale';
import { buildStorefrontPath } from '../../utils/paths';
import { getCartItemPricing } from '../../utils/cartQuantityOffers';
import { ExpansePrice, pickProductsBySlug } from './ExpanseShared';
import { EXPANSE_SPRING_SLUGS } from './expanseContent';
import './expanse.css';

const ExpanseCart: React.FC = () => {
  const location = useLocation();
  const { locale } = useStorefrontLocale();
  const items = useCartStore((state) => state.items);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const subtotal = useCartStore((state) => state.getSubtotal());
  const { products } = useProducts({ limit: 24 });

  const recommendations = useMemo(
    () =>
      pickProductsBySlug(
        products.filter((product) => !items.some((item) => item.productId === product.id)),
        EXPANSE_SPRING_SLUGS,
        4,
      ),
    [products, items],
  );

  const linkTo = (href: string) =>
    buildStorefrontPath(location.pathname, href, location.search);

  return (
    <div className="expanse-theme ex-cart" dir={locale === 'en' ? 'ltr' : 'rtl'}>
      <div className="ex-container">
        <h1 className="ex-cart-title">{locale === 'en' ? 'Cart' : 'السلة'}</h1>

        {items.length === 0 ? (
          <div className="ex-cart-empty">
            <p>{locale === 'en' ? 'Your cart is empty.' : 'سلتك لسه فاضية.'}</p>
            <Link className="ex-btn" to={linkTo('/shop')}>
              {locale === 'en' ? 'Continue shopping' : 'كمّلي تسوق'}
            </Link>
          </div>
        ) : (
          <div className="ex-cart-layout">
            <div className="ex-cart-items">
              {items.map((item) => (
                <div className="ex-cart-row" key={item.id}>
                  <div className="ex-cart-image">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} />
                    ) : null}
                  </div>
                  <div className="ex-cart-info">
                    <Link
                      className="ex-cart-name"
                      to={linkTo(`/product/${encodeURIComponent(item.productSlug || item.productId)}`)}
                    >
                      {item.name}
                    </Link>
                    <div className="ex-cart-qty">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, Math.max(1, item.quantity - 1))}
                        aria-label={locale === 'en' ? 'Decrease quantity' : 'تقليل الكمية'}
                      >
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                        aria-label={locale === 'en' ? 'Increase quantity' : 'زيادة الكمية'}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="ex-cart-remove"
                      onClick={() => removeItem(item.id)}
                    >
                      {locale === 'en' ? 'Remove' : 'إزالة'}
                    </button>
                  </div>
                  <div className="ex-cart-price">
                    <ExpansePrice value={getCartItemPricing(item, items).lineSubtotal} locale={locale} />
                  </div>
                </div>
              ))}

              <div className="ex-cart-continue">
                <Link className="ex-cart-continue-link" to={linkTo('/shop')}>
                  ← {locale === 'en' ? 'Continue shopping' : 'كمّلي تسوق'}
                </Link>
              </div>
            </div>

            <aside className="ex-cart-summary">
              <div className="ex-cart-summary-row">
                <span>{locale === 'en' ? 'Subtotal' : 'المجموع الفرعي'}</span>
                <ExpansePrice value={subtotal} locale={locale} />
              </div>
              <Link className="ex-btn ex-cart-checkout" to={linkTo('/checkout')}>
                {locale === 'en' ? 'Check out' : 'إتمام الشراء'}
              </Link>
              <Link className="ex-btn is-outline ex-cart-continue-btn" to={linkTo('/shop')}>
                {locale === 'en' ? 'Continue shopping' : 'متابعة التسوق'}
              </Link>
              <p className="ex-cart-note">
                {locale === 'en'
                  ? 'Shipping, taxes, and discount codes calculated at checkout.'
                  : 'الشحن والضرائب وأكواد الخصم بتتحسب في صفحة الدفع.'}
              </p>
            </aside>
          </div>
        )}

        {recommendations.length ? (
          <div className="ex-cart-recommendations">
            <div className="ex-section-head">
              <h2 className="ex-section-title">
                {locale === 'en' ? 'Goes great with' : 'يكمّل طلبك'}
              </h2>
            </div>
            <div className="ex-product-rail ex-cart-rail">
              {recommendations.map((product) => (
                <Link
                  className="ex-product-card"
                  key={product.id}
                  to={linkTo(`/product/${encodeURIComponent(product.slug || product.id)}`)}
                >
                  <div className="ex-product-media">
                    {product.images?.[0] ? (
                      <img src={product.images[0]} alt={product.name} loading="lazy" />
                    ) : null}
                  </div>
                  <div className="ex-product-meta">
                    <span className="ex-product-title">{product.name}</span>
                    <span className="ex-product-price">
                      <ExpansePrice value={product.price} locale={locale} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default ExpanseCart;
