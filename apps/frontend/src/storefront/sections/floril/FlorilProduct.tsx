import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useProduct } from '../../hooks/useProduct';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { FLORIL_PRODUCTS, demoFlorilProduct, florilAsset } from './florilData';
import { FlorilProductCard, type FlorilCard } from './FlorilProductCard';
import './floril.css';

const PDP_DESCRIPTION =
  'Fusce fermentum odio nec arcu. Praesent vestibulum dapibus nibh. Nullam nulla eros, ultricies sit amet, nonummy id, imperdiet feugiat, pede. Aenean leo ligula, porttitor eu, consequat vitae, eleifend ac, enim. Phasellus dolor.';
const EDITORIAL_IMAGE = florilAsset('editorial-1.jpg');
const EDITORIAL_IMAGE_TWO = florilAsset('editorial-2.jpg');
const DEFAULT_SIZES = ['SMALL', 'BIG'];

const FlorilProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const toggleWishlist = useWishlistStore((state) => state.toggleItem);

  const isPreview = Boolean(resolvePreviewThemeId(location.search)) && resolvePreviewSource(location.search) === 'marketplace';
  const demo = isPreview ? demoFlorilProduct(id) : null;
  const { product } = useProduct(id, { enabled: Boolean(id) && !demo });
  const { products: liveProducts } = useProducts({ limit: 8 }, null, { enabled: !isPreview });

  const [activeImage, setActiveImage] = useState(0);
  const [activeColor, setActiveColor] = useState(0);
  const [size, setSize] = useState(DEFAULT_SIZES[0]);
  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState<'description' | 'additional' | 'review'>('description');

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'USD';
  const scoped = (route: string) => buildStorefrontPath(location.pathname, route, location.search);
  const formatPrice = (value: number) =>
    isPreview ? `$${value.toFixed(2)} USD` : formatStorefrontCurrency(value, currency);

  const name = demo?.name || product?.name || 'Flower Beautiful';
  const price = demo?.price ?? (Number(product?.price) || 0);
  const gallery = useMemo(() => {
    if (demo) {
      return [demo.image, demo.hoverImage, florilAsset('p1.jpg'), florilAsset('p7.jpg')].filter(Boolean) as string[];
    }
    if (product?.images?.length) return product.images;
    if (product) return [getPrimaryProductImage(product) || florilAsset('p2.jpg')];
    return [florilAsset('p2.jpg'), florilAsset('p2-hover.jpg')];
  }, [demo, product]);

  const colors = demo?.colors?.length ? demo.colors : ['#e62263', '#ff2f92', '#ffb400'];
  const productKey = demo?.id || product?.id || id || 'floril-product';
  const wished = wishlistItems.some((item) => item.productId === productKey);

  useEffect(() => {
    setActiveImage(0);
    setQuantity(1);
  }, [id]);

  useEffect(() => {
    document.title = `${name} | FLORIL`;
  }, [name]);

  const addToCart = () => {
    addItem(
      {
        productId: productKey,
        name,
        price,
        imageUrl: gallery[activeImage] || gallery[0] || florilAsset('p2.jpg'),
        quantity,
        attributes: { Size: size, Color: colors[activeColor] },
      },
      { openCart: true },
    );
  };

  const buyNow = () => {
    addToCart();
    navigate(scoped('/checkout'));
  };

  const latest = useMemo<FlorilCard[]>(() => {
    if (isPreview || !liveProducts.length) {
      return FLORIL_PRODUCTS.slice(0, 4).map((item) => ({
        ...item,
        href: scoped(`/product/${encodeURIComponent(item.slug)}`),
      }));
    }
    return liveProducts.slice(0, 4).map((item) => ({
      id: item.id,
      slug: item.slug,
      name: item.name,
      price: Number(item.price) || 0,
      image: getPrimaryProductImage(item) || florilAsset('p1.jpg'),
      hoverImage: item.images?.[1],
      href: scoped(`/product/${encodeURIComponent(item.slug || item.id)}`),
    }));
  }, [isPreview, liveProducts, location.pathname, location.search]);

  return (
    <div className="floril-theme" dir="ltr" lang="en">
      <div className="fl-wrap fl-pdp-breadcrumb">
        <Link to={scoped('/')}>Home</Link>
        <span>›</span>
        <span>{name}</span>
      </div>

      <section className="fl-wrap fl-pdp">
        <div className="fl-pdp-top">
          <div className="fl-pdp-gallery">
            <div className="fl-pdp-thumbs">
              {gallery.slice(0, 4).map((image, index) => (
                <button
                  key={`${image}-${index}`}
                  type="button"
                  className={`fl-pdp-thumb${index === activeImage ? ' is-active' : ''}`}
                  onClick={() => setActiveImage(index)}
                  aria-label={`View image ${index + 1}`}
                >
                  <img src={image} alt="" />
                </button>
              ))}
            </div>
            <div className="fl-pdp-main">
              <img src={gallery[activeImage]} alt={name} />
            </div>
          </div>

          <div className="fl-pdp-info">
            <h1>{name}</h1>
            <p className="fl-pdp-price">{formatPrice(price)}</p>
            <button type="button" className="fl-size-guide">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4" />
              </svg>
              Size guide
            </button>

            <p className="fl-pdp-label">Color</p>
            <div className="fl-pdp-colors">
              {colors.map((color, index) => (
                <button
                  key={`${color}-${index}`}
                  type="button"
                  aria-label={`Color ${index + 1}`}
                  className={`fl-pdp-color${index === activeColor ? ' is-active' : ''}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setActiveColor(index)}
                />
              ))}
            </div>

            <p className="fl-pdp-label">Size</p>
            <div className="fl-pdp-sizes">
              {DEFAULT_SIZES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`fl-pdp-size${size === item ? ' is-active' : ''}`}
                  onClick={() => setSize(item)}
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="fl-pdp-buy">
              <button type="button" className="fl-pdp-add" onClick={addToCart}>Add to cart</button>
              <div className="fl-qty">
                <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>−</button>
                <span>{quantity}</span>
                <button type="button" aria-label="Increase quantity" onClick={() => setQuantity((value) => value + 1)}>+</button>
              </div>
              <button
                type="button"
                className="fl-action"
                aria-label="Buy now"
                onClick={buyNow}
                style={{ border: '1px solid #dddddd', height: 48, width: 48 }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </button>
            </div>

            <button type="button" className="fl-pdp-wishlist" onClick={() => toggleWishlist(productKey)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill={wished ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
              </svg>
              {wished ? 'Added to wishlist' : 'Add to wishlist'}
            </button>

            <div className="fl-pdp-meta">
              <div><strong>Categories:</strong> Best seller, New</div>
              <div><strong>Share:</strong> Facebook · Twitter · Pinterest</div>
            </div>
          </div>

          <aside className="fl-pdp-trust">
            <div className="fl-pdp-trust-item">
              <img src={florilAsset('icon-return.png')} alt="" />
              <div>
                <h4>Money return</h4>
                <p>30 days for free return</p>
              </div>
            </div>
            <div className="fl-pdp-trust-item">
              <img src={florilAsset('icon-support.png')} alt="" />
              <div>
                <h4>Support 24/7</h4>
                <p>Support 24 hours a day</p>
              </div>
            </div>
            <div className="fl-pdp-trust-item">
              <img src={florilAsset('icon-shipping.png')} alt="" />
              <div>
                <h4>Free shipping</h4>
                <p>Only order from $200</p>
              </div>
            </div>
          </aside>
        </div>

        <div className="fl-pdp-tabs">
          <div className="fl-pdp-tabs-inner">
            <button type="button" className={tab === 'description' ? 'is-active' : ''} onClick={() => setTab('description')}>Description</button>
            <button type="button" className={tab === 'additional' ? 'is-active' : ''} onClick={() => setTab('additional')}>Additional information</button>
            <button type="button" className={tab === 'review' ? 'is-active' : ''} onClick={() => setTab('review')}>Review</button>
          </div>
        </div>
        <div className="fl-pdp-panel">
          {tab === 'description' ? <p>{PDP_DESCRIPTION}</p> : null}
          {tab === 'additional' ? <p>Fresh flowers, hand-tied in our atelier. Stem length 50–60 cm. Vase not included.</p> : null}
          {tab === 'review' ? <p>No reviews yet. Be the first to review this bouquet.</p> : null}
        </div>

        <div className="fl-editorial">
          <img src={EDITORIAL_IMAGE} alt="Adjustable bouquet wrap" loading="lazy" />
          <div>
            <h2>Adjustable Hook &amp; Loop Fastener</h2>
            <p>{PDP_DESCRIPTION}</p>
            <Link to={scoped('/shop')}>Buy now</Link>
          </div>
        </div>
        <div className="fl-editorial">
          <div>
            <h2>Adjustable Hook &amp; Loop Fastener</h2>
            <p>{PDP_DESCRIPTION}</p>
            <Link to={scoped('/shop')}>Buy now</Link>
          </div>
          <img src={EDITORIAL_IMAGE_TWO} alt="Fresh seasonal flowers" loading="lazy" />
        </div>

        <div className="fl-latest">
          <h2>Latest products</h2>
          <div className="fl-product-grid">
            {latest.slice(0, 3).map((card) => (
              <FlorilProductCard key={card.id} card={card} formatPrice={formatPrice} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default FlorilProduct;
