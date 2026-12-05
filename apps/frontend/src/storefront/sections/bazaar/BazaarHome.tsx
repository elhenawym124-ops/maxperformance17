import React from 'react';
import { Link } from 'react-router-dom';

const A = '/assets/themes/menswear-bazaar';

const products = [
  { name: 'DNK Yellow Shoes', cat: 'Men', price: '$120.00', was: '$150.00', image: `${A}/shoe-yellow.jpg`, sale: true, dots: ['#1e3a8a', '#0e7490', '#b45309'] },
  { name: 'DNK Blue Shoes', cat: 'Men', price: '$240.00', was: '$200.00', image: `${A}/shoe-blue.jpg`, sale: true, dots: ['#15803d', '#b91c1c', '#f59e0b'] },
  { name: 'Dark Brown Jeans', cat: 'Men', price: '$150.00', image: `${A}/jeans-brown.jpg`, dots: [] },
  { name: 'Blue Denim Jeans', cat: 'Women', price: '$150.00', image: `${A}/jeans-blue.jpg`, dots: [] },
  { name: 'Basic Gray Jeans', cat: 'Women', price: '$150.00', image: `${A}/jeans-gray.jpg`, dots: [] },
  { name: 'Blue Denim Shorts', cat: 'Women', price: '$130.00', was: '$150.00', image: `${A}/shorts.jpg`, sale: true, dots: ['#78350f', '#7c2d12', '#9a3412'] },
  { name: 'Anchor Bracelet', cat: 'Women', price: '$180.00', was: '$150.00', image: `${A}/bracelet-anchor.jpg`, dots: [] },
  { name: 'Boho Bangle Bracelet', cat: 'Women', price: '$170.00', was: '$150.00', image: `${A}/bracelet-boho.jpg`, dots: ['#0e7490', '#16a34a', '#dc2626'] },
  { name: 'Light Brown Purse', cat: 'Women', price: '$150.00', image: `${A}/purse-brown.jpg`, dots: ['#1d4ed8', '#7c3aed', '#db2777'] },
  { name: 'Bright Red Bag', cat: 'Women', price: '$140.00', was: '$100.00', image: `${A}/bag-red.jpg`, dots: ['#1d4ed8', '#7c3aed', '#db2777'] },
];

const features = [
  { title: 'Worldwide Shipping', note: 'It elit tellus, luctus nec ullamcorper mattis.' },
  { title: 'Best Quality', note: 'It elit tellus, luctus nec ullamcorper mattis.' },
  { title: 'Best Offers', note: 'It elit tellus, luctus nec ullamcorper mattis.' },
  { title: 'Secure Payments', note: 'It elit tellus, luctus nec ullamcorper mattis.' },
];

export const BazaarHome: React.FC = () => (
  <div className="bg-white text-[#222222]">
    {/* Hero */}
    <section
      className="relative flex min-h-[560px] items-center bg-cover bg-center md:min-h-[767px]"
      style={{ backgroundImage: `url(${A}/hero.jpg)` }}
    >
      <div className="absolute inset-0 bg-[#0b3448]/55" />
      <div className="relative z-10 mx-auto w-full max-w-[1170px] px-5 py-16 text-start text-white md:px-6">
        <h1 className="max-w-2xl font-sans text-[38px] font-semibold leading-[1.08] tracking-tight md:text-[66px]">
          Raining Offers For Hot Summer!
        </h1>
        <p className="mt-4 text-[20px] font-medium md:text-[26px]">25% Off On All Products</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link to="/shop" className="inline-flex h-11 items-center justify-center bg-white px-6 text-[12px] font-bold uppercase tracking-[0.08em] text-[#222222] hover:bg-[#f2f2f2]">
            Shop Now
          </Link>
          <Link to="/shop" className="inline-flex h-11 items-center justify-center border border-white px-6 text-[12px] font-bold uppercase tracking-[0.08em] text-white hover:bg-white hover:text-[#222222]">
            Find More
          </Link>
        </div>
      </div>
    </section>

    {/* Logos */}
    <section className="border-b border-[#eeeeee] bg-white py-8">
      <div className="mx-auto flex max-w-[1170px] flex-wrap items-center justify-center gap-10 px-5 opacity-60 md:gap-16">
        {[1, 2, 3, 4, 5].map((n) => (
          <img key={n} src={`${A}/logo${n}.png`} alt={`logo ${n}`} className="h-7 w-auto object-contain" loading="lazy" />
        ))}
      </div>
    </section>

    {/* Three promos */}
    <section className="bg-white py-20 md:py-24">
      <div className="mx-auto grid max-w-[1170px] grid-cols-1 gap-5 px-5 md:grid-cols-3 md:px-6">
        {[
          { image: `${A}/promo-women.jpg`, title: '20% Off On Tank Tops', cta: 'Shop Now' },
          { image: `${A}/promo-men.jpg`, title: 'Latest Eyewear For You', cta: 'Shop Now' },
          { image: `${A}/promo-shoes.jpg`, title: "Let's Lorem Suit Up!", cta: 'Check Out' },
        ].map((promo) => (
          <Link
            key={promo.title}
            to="/shop"
            className="group relative flex h-[460px] flex-col items-center justify-center overflow-hidden bg-cover bg-center text-center text-white transition-transform duration-500 hover:scale-[1.01] md:h-[520px]"
            style={{ backgroundImage: `url(${promo.image})` }}
          >
            <div className="absolute inset-0 bg-black/35 transition-colors group-hover:bg-black/45" />
            <div className="relative z-10 px-6">
              <h2 className="text-[24px] font-semibold leading-tight md:text-[26px]">{promo.title}</h2>
              <p className="mx-auto mt-2 max-w-[240px] text-[12px] leading-6 text-white/85">
                Lorem ipsum dolor sit amet, consectetur adipiscing elit.
              </p>
              <span className="mt-5 inline-flex h-10 items-center justify-center bg-white px-6 text-[11px] font-bold uppercase tracking-[0.08em] text-[#222222]">
                {promo.cta}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>

    {/* Featured products */}
    <section className="bg-[#f7f8fa] py-20 md:py-24">
      <div className="mx-auto max-w-[1170px] px-5 md:px-6">
        <div className="mb-10 text-center">
          <h2 className="text-[34px] font-semibold tracking-tight md:text-[42px]">Featured Products</h2>
          <span className="mx-auto mt-3 block h-[3px] w-16 bg-[#2f7fbf]" />
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3 lg:grid-cols-5">
          {products.map((p) => (
            <Link key={p.name} to="/shop" className="group block text-start">
              <div className="relative aspect-square overflow-hidden bg-white">
                {p.sale ? (
                  <span className="absolute start-2 top-2 z-10 bg-[#e8edf2] px-2 py-1 text-[10px] font-semibold text-[#333333]">Sale!</span>
                ) : null}
                <img src={p.image} alt={p.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              </div>
              <h3 className="mt-3 text-[14px] font-semibold text-[#222222]">{p.name}</h3>
              <p className="text-[11px] text-[#8a8a8a]">{p.cat}</p>
              <div className="mt-1 flex items-baseline gap-2 text-[13px] text-[#2f7fbf]">
                <span>{p.price}</span>
                {p.was ? <span className="text-[11px] text-[#999999] line-through">{p.was}</span> : null}
              </div>
              {p.dots.length ? (
                <div className="mt-2 flex gap-1.5">
                  {p.dots.map((dot) => (
                    <span key={dot} className="h-2.5 w-2.5 rounded-full border border-white shadow-[0_0_0_1px_#ddd]" style={{ backgroundColor: dot }} />
                  ))}
                </div>
              ) : null}
            </Link>
          ))}
        </div>
      </div>
    </section>

    {/* Special edition banner */}
    <section
      className="relative flex min-h-[480px] items-center bg-cover bg-center md:min-h-[560px]"
      style={{ backgroundImage: `url(${A}/banner.jpg)` }}
    >
      <div className="absolute inset-0 bg-[#bfe3f2]/35" />
      <div className="relative z-10 mx-auto w-full max-w-[1170px] px-5 text-start md:px-6">
        <p className="text-[12px] font-semibold text-[#3c6b80]">Limited Time Offer</p>
        <h2 className="mt-1 text-[34px] font-semibold tracking-tight text-[#1e4f63] md:text-[46px]">Special Edition</h2>
        <p className="mt-3 max-w-md text-[13px] leading-6 text-[#3c6b80]">
          Lorem ipsum dolor sit amet, consectetur adipiscing elit. Ut elit tellus, luctus nec ullamcorper mattis.
        </p>
        <p className="mt-2 text-[13px] font-semibold text-[#1e4f63]">Buy This T-shirt At 20% Discount, Use Code OFF20</p>
        <Link to="/shop" className="mt-6 inline-flex h-10 items-center justify-center bg-white px-6 text-[11px] font-bold uppercase tracking-[0.08em] text-[#222222]">
          Shop Now
        </Link>
      </div>
    </section>

    {/* Features */}
    <section className="bg-white py-20 md:py-24">
      <div className="mx-auto grid max-w-[1170px] grid-cols-1 gap-10 px-5 sm:grid-cols-2 md:grid-cols-4 md:px-6">
        {features.map((f) => (
          <div key={f.title} className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#222222]">
              <span className="h-4 w-4 rounded-full border-2 border-[#222222]" />
            </div>
            <h3 className="mt-4 text-[15px] font-semibold">{f.title}</h3>
            <p className="mx-auto mt-1 max-w-[220px] text-[11px] leading-5 text-[#777777]">{f.note}</p>
          </div>
        ))}
      </div>
    </section>

    {/* Footer */}
    <footer className="border-t border-[#eeeeee] bg-white pt-14 text-[#333333]">
      <div className="mx-auto grid max-w-[1170px] gap-10 px-5 pb-12 sm:grid-cols-2 md:grid-cols-4 md:px-6">
        <div>
          <h3 className="text-[15px] font-semibold">Quick Links</h3>
          <ul className="mt-4 space-y-2 text-[12px] text-[#666666]">
            {['Home', 'About', 'My Account', 'Cart', 'Contact'].map((x) => (
              <li key={x}><Link to="/shop" className="inline-flex min-h-[24px] items-center hover:text-[#2f7fbf]">{x}</Link></li>
            ))}
          </ul>
        </div>
        {[
          { title: 'For Her', links: ['Women Jeans', 'Tops and Shirts', 'Women Jackets', 'Heels and Flats', 'Women Accessories'] },
          { title: 'For Him', links: ['Men Jeans', 'Men Shirts', 'Men Shoes', 'Men Accessories', 'Men Jackets'] },
          { title: 'Download', links: [] },
        ].map((col) => (
          <div key={col.title}>
            <h3 className="text-[15px] font-semibold">{col.title}</h3>
            <ul className="mt-4 space-y-2 text-[12px] text-[#666666]">
              {col.links.map((x) => (
                <li key={x}><Link to="/shop" className="inline-flex min-h-[24px] items-center hover:text-[#2f7fbf]">{x}</Link></li>
              ))}
            </ul>
            {col.title === 'Download' ? (
              <img src={`${A}/logo1.png`} alt="store" className="mt-4 h-9 w-auto opacity-70" loading="lazy" />
            ) : null}
          </div>
        ))}
      </div>
      <div className="border-t border-[#eeeeee] py-5">
        <div className="mx-auto flex max-w-[1170px] flex-col items-center justify-between gap-2 px-5 text-[11px] text-[#888888] md:flex-row md:px-6">
          <p>Copyright © 2026 Brandstore</p>
          <p>Powered by Brandstore</p>
        </div>
      </div>
    </footer>
  </div>
);

export default BazaarHome;
