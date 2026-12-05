import React from 'react';
import { Link } from 'react-router-dom';

const A = '/assets/themes/menswear-noor';
const product = (image: string, name: string, price: string, was: string, off: string) => ({ image, name, price, was, off });

const menHoodies = [
  product(`${A}/mh-1.webp`, 'Quarter Zipper Hoodie Black', '899 EGP', '1,199 EGP', '25% OFF'),
  product(`${A}/mh-2.webp`, 'Quarter Zipper Hoodie Beige', '899 EGP', '1,199 EGP', '25% OFF'),
  product(`${A}/mh-3.webp`, 'Zikr Hoodie Burgundy', '999 EGP', '1,399 EGP', '29% OFF'),
  product(`${A}/mh-4.webp`, 'Washed Hoodie Grey', '950 EGP', '1,250 EGP', '24% OFF'),
  product(`${A}/mh-5.webp`, 'Bardn w Salamn Brown', '999 EGP', '1,350 EGP', '26% OFF'),
  product(`${A}/mh-6.webp`, 'Stabraq Camouflage Hoodie', '1,050 EGP', '1,400 EGP', '25% OFF'),
  product(`${A}/mh-7.webp`, 'Zebaqy Hoodie', '980 EGP', '1,300 EGP', '25% OFF'),
  product(`${A}/mh-8.webp`, 'Afterlife Hoodie Navy', '1,100 EGP', '1,450 EGP', '24% OFF'),
];
const menSweatpants = [
  product(`${A}/ms-1.webp`, 'Wide-Leg Sweatpants Navy', '799 EGP', '999 EGP', '20% OFF'),
  product(`${A}/ms-2.webp`, 'Sports Joggers Gray Marl', '749 EGP', '950 EGP', '21% OFF'),
  product(`${A}/ms-3.webp`, 'Wide-Leg Sweatpants Heath', '799 EGP', '999 EGP', '20% OFF'),
  product(`${A}/ms-4.webp`, 'Sports Joggers Heather Grey', '749 EGP', '950 EGP', '21% OFF'),
];
const womenHoodies = ['wh-1.avif', 'wh-2.png', 'wh-3.avif', 'wh-4.avif', 'wh-5.avif', 'wh-6.avif'].map((f, i) =>
  product(`${A}/${f}`, ['K-Pop Demon Hunters Hoodie', 'Relaxed Oversized Casual Hoodie', 'Essential Sports Hoodie', 'Core Long Sleeve Hoodie', 'Standard Fit Printed Hoodie', 'Oversized Printed Long Sleeve'][i], `${899 + i * 50} EGP`, `${1,199 + i * 50} EGP`, '25% OFF'));
const womenSweatpants = ['ws-1.webp', 'ws-2.webp', 'ws-3.webp', 'ws-4.webp', 'ws-5.webp', 'ws-6.webp', 'ws-7.webp', 'ws-8.webp'].map((f, i) =>
  product(`${A}/${f}`, ['Elastic Waist Wide Leg Joggers', "Stripe Detailed Women's Sweatpants", 'Elastic Waist Wide Leg Women', "Women's Wide Leg Sweatpants", 'Basic Elastic Wide Leg Joggers', 'Wide Leg Soft Touch Sweatpants', "Women's Sweatpants With Pockets", 'Striped Detailed Sweatpants'][i], `${699 + (i % 4) * 50} EGP`, `${899 + (i % 4) * 50} EGP`, '20% OFF'));

const Gard: React.FC<{ p: ReturnType<typeof product> }> = ({ p }) => (
  <Link to="/shop" className="group block text-start">
    <div className="relative aspect-[3/4] overflow-hidden bg-[#f4f4f4]">
      <span className="absolute start-2 top-2 z-10 bg-[#f07a2a] px-1.5 py-0.5 text-[9px] font-bold text-white">{p.off}</span>
      <img src={p.image} alt={p.name} loading="lazy" className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105" />
    </div>
    <h3 className="mt-2 line-clamp-1 text-[12px] font-semibold text-[#222222]">{p.name}</h3>
    <p className="mt-0.5 text-[12px] font-bold text-[#e23b3b]">{p.price} <span className="ms-1 text-[10px] font-normal text-[#999999] line-through">{p.was}</span></p>
    <span className="mt-1 inline-flex border border-[#dddddd] px-2 py-0.5 text-[9px] font-semibold uppercase text-[#555555]">Quick view</span>
  </Link>
);

export const NoorHome: React.FC = () => (
  <div className="bg-white text-[#222222]">
    {/* Hero */}
    <section className="relative flex min-h-[520px] items-center bg-cover bg-center md:min-h-[600px]" style={{ backgroundImage: `url(${A}/hero.jpg)` }}>
      <div className="absolute inset-0 bg-black/15" />
      <div className="relative z-10 mx-auto w-full max-w-[1425px] px-6 text-start md:px-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/80">Overold collection</p>
        <h1 className="mt-2 max-w-xl font-sans text-[42px] font-bold leading-[0.98] text-white md:text-[76px]">The spring edit</h1>
        <p className="mt-3 max-w-md text-[13px] text-white/85 md:text-[15px]">Basics, layering, and warm-weather pieces for everyday movement.</p>
        <Link to="/shop" className="mt-6 inline-flex h-11 items-center justify-center bg-white px-7 text-[12px] font-bold text-[#222222]">Shop now</Link>
      </div>
    </section>

    {/* Categories */}
    <section className="bg-white py-8 md:py-10">
      <div className="mx-auto grid max-w-[1425px] grid-cols-2 gap-4 px-4 md:grid-cols-4 md:px-6">
        {[
          { image: `${A}/cat-men-hoodies.jpg`, label: 'Men Hoodies' },
          { image: `${A}/cat-men-sweatpants.jpg`, label: 'Men Sweatpants' },
          { image: `${A}/cat-women-hoodies.jpg`, label: 'Women Hoodies' },
          { image: `${A}/cat-women-sweatpants.jpg`, label: 'Women Sweatpants' },
        ].map((c) => (
          <Link key={c.label} to="/shop" className="group relative block aspect-square overflow-hidden bg-[#f4f4f4]">
            <img src={c.image} alt={c.label} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
            <span className="absolute inset-x-0 bottom-0 bg-black/45 p-3 text-center text-[13px] font-semibold text-white">{c.label}</span>
          </Link>
        ))}
      </div>
    </section>

    {/* Marquee */}
    <div className="w-full overflow-hidden bg-black py-3 text-white">
      <div className="flex w-max gap-10 whitespace-nowrap text-[24px] font-black uppercase tracking-[0.06em] md:text-[32px]">
        {[0, 1, 2].map((n) => (
          <React.Fragment key={n}>
            <span>Limited Edition Collection</span><span>·</span><span>Limited Edition Collection</span><span>·</span>
          </React.Fragment>
        ))}
      </div>
    </div>

    {/* Men Hoodies */}
    <section className="bg-white py-10 md:py-12">
      <div className="mx-auto max-w-[1425px] px-4 md:px-6">
        <h2 className="mb-6 text-center text-[28px] font-bold md:text-[42px]">Men Hoodies</h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-4">
          {menHoodies.map((p) => <Gard key={p.name} p={p} />)}
        </div>
      </div>
    </section>

    {/* Transformation */}
    <section className="bg-[#f7f7f7] py-10 md:py-12">
      <div className="mx-auto max-w-[1200px] px-4 text-center md:px-6">
        <h2 className="text-[26px] font-bold md:text-[32px]">See the Transformation</h2>
        <p className="mt-2 text-[12px] text-[#777777]">One piece, two looks — styled for day and night.</p>
        <div className="mt-7 grid grid-cols-2 gap-3">
          <img src={`${A}/before.webp`} alt="Before" loading="lazy" className="aspect-[4/3] w-full object-cover" />
          <img src={`${A}/after.webp`} alt="After" loading="lazy" className="aspect-[4/3] w-full object-cover" />
        </div>
      </div>
    </section>

    {/* Men Sweatpants */}
    <section className="bg-white py-10 md:py-12">
      <div className="mx-auto max-w-[1200px] px-4 md:px-6">
        <h2 className="mb-6 text-center text-[28px] font-bold md:text-[42px]">Men Sweatpants</h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-4">
          {menSweatpants.map((p) => <Gard key={p.name} p={p} />)}
        </div>
      </div>
    </section>

    {/* Blue offer */}
    <section className="bg-[#7d9aa8] py-12 text-center text-white md:py-16">
      <h2 className="mx-auto max-w-3xl px-4 text-[30px] font-bold leading-tight md:text-[40px]">30% Off Your Order When You Spend $140+</h2>
      <p className="mt-2 text-[12px] text-white/80">Discount Automatically Applied at Checkout.</p>
      <Link to="/shop" className="mt-5 inline-flex h-10 items-center justify-center bg-white px-6 text-[11px] font-bold text-[#222222]">Shop now</Link>
    </section>

    {/* Women Hoodies */}
    <section className="bg-white py-8 md:py-10">
      <div className="relative mx-auto max-w-[1425px] overflow-hidden">
        <img src={`${A}/cat-women-hoodies.jpg`} alt="Women Hoodies" className="h-[260px] w-full object-cover md:h-[412px]" loading="lazy" />
        <div className="absolute inset-0 flex items-center justify-center bg-black/20">
          <h2 className="text-[40px] font-light text-white md:text-[56px]">Women Hoodies</h2>
        </div>
      </div>
      <div className="mx-auto mt-6 grid max-w-[1200px] grid-cols-2 gap-x-4 gap-y-6 px-4 md:grid-cols-3 md:px-6">
        {womenHoodies.map((p) => <Gard key={p.name} p={p} />)}
      </div>
    </section>

    {/* Shop the look */}
    <section className="bg-[#f7f7f7] py-10 md:py-12">
      <div className="mx-auto max-w-[1200px] px-4 md:px-6">
        <h2 className="mb-6 text-center text-[28px] font-bold md:text-[38px]">Shop the look</h2>
        <div className="grid gap-5 md:grid-cols-[1.1fr_0.9fr]">
          <div className="relative overflow-hidden">
            <img src={`${A}/look.jpg`} alt="City nights look" loading="lazy" className="h-full min-h-[360px] w-full object-cover" />
            <span className="absolute bottom-4 start-4 text-[22px] font-semibold text-white">City nights</span>
          </div>
          <div className="space-y-3">
            {womenHoodies.slice(0, 4).map((p) => (
              <Link key={p.name} to="/shop" className="flex items-center gap-3 bg-white p-2">
                <img src={p.image} alt={p.name} loading="lazy" className="h-20 w-16 object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold">{p.name}</span>
                  <span className="text-[11px] text-[#777777]">{p.price}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>

    {/* Women Sweatpants */}
    <section className="bg-white py-10 md:py-12">
      <div className="mx-auto max-w-[1425px] px-4 md:px-6">
        <h2 className="mb-6 text-center text-[28px] font-bold md:text-[42px]">Women Sweatpants</h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-4">
          {womenSweatpants.map((p) => <Gard key={p.name} p={p} />)}
        </div>
      </div>
    </section>

    {/* Reviews */}
    <section className="bg-white py-10 md:py-12">
      <div className="mx-auto max-w-[1425px] px-4 md:px-6">
        <h2 className="mb-7 text-center text-[26px] font-bold md:text-[32px]">What customers are saying</h2>
        <div className="grid gap-4 md:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-[#1c1c1c] p-5 text-white">
              <div className="flex gap-0.5 text-[#f5b301]">{'★★★★★'.split('').map((s, i) => <span key={i}>{s}</span>)}</div>
              <p className="mt-3 text-[12px] leading-6 text-white/85">“Great quality and true to size. The fabric feels premium and the fit is exactly what I wanted.”</p>
              <p className="mt-4 text-[11px] font-semibold">Verified buyer</p>
            </div>
          ))}
        </div>
      </div>
    </section>

    {/* Features */}
    <section className="border-y border-[#eeeeee] bg-white py-8">
      <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-6 px-4 text-center md:grid-cols-4 md:px-6">
        {['Fast shipping', 'Easy returns', 'Secure payment', '24/7 support'].map((f) => (
          <div key={f} className="text-[12px] font-semibold">{f}</div>
        ))}
      </div>
    </section>

    {/* Newsletter + footer */}
    <footer className="bg-[#1b1b1b] text-white">
      <div className="mx-auto max-w-[1200px] px-4 py-10 text-center md:px-6">
        <h2 className="text-[26px] font-bold md:text-[34px]">Subscribe to Our Newsletter</h2>
        <p className="mt-2 text-[12px] text-white/70">Subscribe for exclusive offers and new drops.</p>
        <form className="mx-auto mt-5 flex max-w-md gap-2">
          <input type="email" placeholder="Your email address" className="min-w-0 flex-1 bg-white px-4 py-2.5 text-[12px] text-black outline-none" />
          <button type="button" className="bg-[#c9a227] px-5 text-[11px] font-bold text-black">Subscribe</button>
        </form>
      </div>
      <div className="border-t border-white/10 py-6 text-center text-[11px] text-white/50">© AVYRO 2026</div>
    </footer>
  </div>
);

export default NoorHome;
