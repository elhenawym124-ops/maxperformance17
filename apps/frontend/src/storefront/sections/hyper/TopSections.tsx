import React from 'react';
import { Link } from 'react-router-dom';
import { collections, newArrivals, categories, hyperImg } from './data';

const Container: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className={`mx-auto w-full max-w-[1425px] px-4 md:px-6 ${className}`}>
    {children}
  </div>
);

const ProductTile: React.FC<{ name: string; price: string; image: string }> = ({
  name,
  price,
  image,
}) => (
  <Link to="/shop" className="group block text-start">
    <div className="aspect-square overflow-hidden bg-[#EFE9DF]">
      <img
        src={image}
        alt={name}
        loading="lazy"
        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
    </div>
    <h3 className="mt-3 text-[14px] font-semibold leading-5 text-[#171717]">{name}</h3>
    <p className="mt-0.5 text-[13px] text-[#6B5B4F]">{price}</p>
  </Link>
);

export const HyperHero: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] pb-2 pt-4 md:pt-6">
    <Container>
      <div className="relative h-[420px] overflow-hidden bg-[#DCD3C6] md:h-[620px]">
        <img
          src={hyperImg('slideshow-2_4b9bfed8-4c88-4c34-a970-423353d0b03e.jpg')}
          alt="Navy blue sofa with paper floor lamp"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(20,16,12,0.55)_0%,rgba(20,16,12,0.18)_42%,rgba(20,16,12,0)_70%)]" />
        <div className="absolute inset-x-0 top-0 p-6 text-start text-white md:p-12">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-white/80">Dining & Kitchen</p>
          <h1 className="mt-2 max-w-[560px] font-heading text-[42px] font-semibold leading-[1.02] tracking-tight md:text-[70px]">
            Spoke Sofa
          </h1>
          <p className="mt-3 max-w-sm text-[13px] leading-6 text-white/85 md:text-[14px]">
            Curated furniture pieces with honest materials and calm silhouettes.
          </p>
          <div className="mt-6 flex items-center gap-3">
            <Link to="/shop" className="inline-flex h-11 items-center justify-center rounded-full bg-[#171717] px-7 text-[12px] font-bold text-white transition-colors hover:bg-black">
              Shop now
            </Link>
            <Link to="/shop" className="inline-flex h-11 items-center justify-center rounded-full border border-white/70 px-7 text-[12px] font-bold text-white transition-colors hover:bg-white hover:text-[#171717]">
              Learn more
            </Link>
          </div>
        </div>
        <div className="absolute bottom-6 end-6 w-[210px] bg-white p-2.5 text-start shadow-[0_24px_60px_-30px_rgba(0,0,0,0.4)] md:w-[250px] md:p-3">
          <img
            src={hyperImg('slideshow-3_a5017f29-7d75-4e6a-9052-3a6b84946846.jpg')}
            alt="Red fluted side table"
            className="aspect-[4/5] w-full object-cover"
            loading="lazy"
          />
          <p className="mt-2 font-heading text-[15px] font-semibold leading-5">Red Fluted Side Table</p>
          <div className="mt-1 flex items-center justify-between text-[12px] text-[#6B5B4F]">
            <span>$240.00</span>
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] underline underline-offset-4">Shop now</span>
          </div>
        </div>
      </div>
    </Container>
  </section>
);

export const HyperNewArrivals: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="mb-8 flex items-end justify-between gap-4">
        <h2 className="font-heading text-[30px] font-semibold tracking-tight text-[#171717] md:text-[38px]">
          New Arrivals
        </h2>
        <Link to="/shop" className="inline-flex min-h-[24px] items-center border-b border-[#171717] pb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#171717]">
          Shop all new arrivals
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-6">
        {newArrivals.map((product) => (
          <ProductTile key={product.name} {...product} />
        ))}
      </div>
    </Container>
  </section>
);

export const HyperCountdown: React.FC = () => (
  <section className="w-full bg-[#EDF26B] py-4 text-[#171717]">
    <Container>
      <div className="flex flex-col items-center justify-between gap-3 md:flex-row">
        <div className="flex items-center gap-4">
          <span className="text-[11px] font-black uppercase tracking-[0.2em]">Flash sale</span>
          <p className="text-[13px] font-semibold">Up to 40% off selected floor models.</p>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 tabular-nums">
            {[['28', 'Days'], ['19', 'Hrs'], ['36', 'Mins'], ['42', 'Secs']].map(([value, label]) => (
              <span key={label} className="flex items-baseline gap-1">
                <span className="text-[20px] font-black leading-none">{value}</span>
                <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-black/60">{label}</span>
              </span>
            ))}
          </div>
          <Link to="/shop" className="inline-flex h-9 items-center justify-center rounded-full bg-[#171717] px-5 text-[11px] font-bold text-white">
            Shop the sale
          </Link>
        </div>
      </div>
    </Container>
  </section>
);

export const HyperCollections: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {collections.map((collection) => (
          <Link
            key={collection.name}
            to="/shop"
            className="group relative block aspect-[3/4] overflow-hidden bg-[#E7DED2]"
          >
            <img
              src={collection.image}
              alt={collection.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_55%,rgba(0,0,0,0.42)_100%)]" />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5 text-start text-white">
              <h3 className="font-heading text-[22px] font-semibold leading-tight md:text-[28px]">
                {collection.name}
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Shop now</span>
            </div>
          </Link>
        ))}
      </div>
    </Container>
  </section>
);

export const HyperCategories: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="mb-8 flex items-end justify-between gap-4">
        <h2 className="font-heading text-[30px] font-semibold tracking-tight text-[#171717] md:text-[38px]">
          Shop By Categories
        </h2>
        <Link to="/shop" className="inline-flex min-h-[24px] items-center border-b border-[#171717] pb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#171717]">
          Shop all categories
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-x-4 gap-y-7 sm:grid-cols-5 lg:grid-cols-10">
        {categories.map((category) => (
          <Link key={category.name} to="/shop" className="group flex flex-col items-center text-center">
            <span className="block h-20 w-20 overflow-hidden rounded-full border border-[#E2D8C9] bg-[#EFE9DF] md:h-24 md:w-24">
              <img
                src={category.image}
                alt={category.name}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </span>
            <span className="mt-2 text-[11px] font-semibold leading-4 text-[#171717]">{category.name}</span>
          </Link>
        ))}
      </div>
    </Container>
  </section>
);
