import React from 'react';
import { Link } from 'react-router-dom';
import {
  features,
  gram,
  hyperImg,
  lookbook,
  offerProducts,
  underTwoHundred,
} from './data';

const Container: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className={`mx-auto w-full max-w-[1425px] px-4 md:px-6 ${className}`}>
    {children}
  </div>
);

const ArrowLink: React.FC<{ label: string }> = ({ label }) => (
  <Link to="/shop" className="inline-flex min-h-[24px] items-center border-b border-[#171717] pb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#171717]">
    {label}
  </Link>
);

const MiniProduct: React.FC<{ name: string; price: string; image: string }> = ({
  name,
  price,
  image,
}) => (
  <Link to="/shop" className="flex items-center gap-3 border-b border-[#E3D8C9] pb-3 last:border-b-0">
    <img src={image} alt={name} loading="lazy" className="h-16 w-16 shrink-0 object-cover" />
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[13px] font-semibold text-[#171717]">{name}</span>
      <span className="mt-0.5 block text-[12px] text-[#6B5B4F]">{price}</span>
    </span>
    <span className="text-[12px] text-[#171717]">→</span>
  </Link>
);

export const HyperFeatured: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="grid items-stretch gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="flex flex-col justify-center py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#6B5B4F]">Featured Collections</p>
          <h2 className="mt-2 font-heading text-[40px] font-semibold leading-[1.02] tracking-tight text-[#171717] md:text-[56px]">
            Heritage Living
          </h2>
          <p className="mt-3 max-w-md text-[14px] leading-7 text-[#6B5B4F]">
            The Haven Collection — honest materials, soft lines, and pieces that age well.
          </p>
          <div className="mt-5 flex gap-6 border-b border-[#E3D8C9] pb-3 text-[12px] font-semibold">
            <span className="border-b-2 border-[#171717] pb-3 text-[#171717]">The Haven Collection</span>
            <span className="text-[#8A7A6A]">Salace Series</span>
          </div>
          <div className="mt-4 space-y-3">
            <MiniProduct name="Turn Chair Vivid" price="$220.00" image={hyperImg('TurnChairVivid.jpg')} />
            <MiniProduct name="Highline Table" price="$450.00" image={hyperImg('HighlineTable.jpg')} />
            <MiniProduct name="Arc Chair Dune" price="$260.00" image={hyperImg('ArcChair.jpg')} />
          </div>
          <Link to="/shop" className="mt-6 inline-flex h-11 w-fit items-center justify-center rounded-full bg-[#171717] px-7 text-[12px] font-bold text-white">
            Discover more
          </Link>
        </div>
        <div className="min-h-[420px] overflow-hidden bg-[#E7DED2]">
          <img
            src={hyperImg('collection-tab-1-v2.jpg')}
            alt="Cream sectional sofa with cushions"
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
      </div>
    </Container>
  </section>
);

export const HyperFavorites: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="mb-7 flex items-end justify-between gap-4">
        <h2 className="font-heading text-[30px] font-semibold tracking-tight text-[#171717] md:text-[38px]">Our Favorite Products</h2>
        <ArrowLink label="Shop all favorites" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          { image: hyperImg('favorite-prd-1-v2.jpg'), title: 'Turn Chair Vivid', price: '$220.00', alt: 'Orange chair by a window' },
          { image: hyperImg('favorite-prd-2-v2.jpg'), title: 'Highline Table', price: '$450.00', alt: 'Glass of red wine and olive oil' },
        ].map((item) => (
          <Link key={item.title} to="/shop" className="group relative block overflow-hidden bg-[#E7DED2]">
            <img src={item.image} alt={item.alt} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-700 group-hover:scale-105" />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-[linear-gradient(180deg,transparent,rgba(0,0,0,0.38))] p-5 text-white">
              <div>
                <h3 className="font-heading text-[22px] font-semibold">{item.title}</h3>
                <p className="text-[12px] text-white/80">{item.price}</p>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Shop now</span>
            </div>
          </Link>
        ))}
      </div>
    </Container>
  </section>
);

export const HyperLooks: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="mb-7 text-center">
        <h2 className="font-heading text-[30px] font-semibold tracking-tight text-[#171717] md:text-[38px]">Get Inspired by Spaces</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {lookbook.map((look) => (
          <div key={look.title} className="group">
            <div className="overflow-hidden bg-[#E7DED2]">
              <img src={look.image} alt={look.title} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-700 group-hover:scale-105" />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="truncate text-[12px] text-[#6B5B4F]">{look.title}</p>
              <Link to="/shop" className="inline-flex min-h-[24px] shrink-0 items-center text-[11px] font-bold uppercase tracking-[0.12em] text-[#171717] underline underline-offset-4">
                Shop this look
              </Link>
            </div>
          </div>
        ))}
      </div>
    </Container>
  </section>
);

export const HyperPromos: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-8 md:py-10">
    <Container>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          { image: hyperImg('home-banner-01.webp'), title: 'Turn Chairs', discount: '40% off', alt: 'Red wooden dining chair' },
          { image: hyperImg('home-banner-02.webp'), title: 'Cross Chairs', discount: '30% off', alt: 'Black wooden armchair' },
        ].map((promo) => (
          <Link key={promo.title} to="/shop" className="group relative block overflow-hidden">
            <img src={promo.image} alt={promo.alt} loading="lazy" className="h-[240px] w-full object-cover transition-transform duration-700 group-hover:scale-105 md:h-[270px]" />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(255,255,255,0.92)_0%,rgba(255,255,255,0.55)_38%,rgba(255,255,255,0)_70%)]" />
            <div className="absolute inset-y-0 start-0 flex max-w-[260px] flex-col justify-center p-6 text-start md:p-8">
              <span className="inline-flex w-fit rounded-full bg-[#171717] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white">
                {promo.discount}
              </span>
              <h3 className="mt-3 font-heading text-[30px] font-semibold leading-tight text-[#171717]">{promo.title}</h3>
              <span className="mt-3 inline-flex h-9 w-fit items-center justify-center rounded-full bg-[#171717] px-5 text-[11px] font-bold text-white">
                Shop now
              </span>
            </div>
          </Link>
        ))}
      </div>
    </Container>
  </section>
);

export const HyperOffers: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="mb-7 flex items-end justify-between gap-4">
        <h2 className="font-heading text-[30px] font-semibold tracking-tight text-[#171717] md:text-[38px]">Shop Our Offers</h2>
        <ArrowLink label="Shop all offers" />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-6">
        {offerProducts.map((product) => (
          <Link key={product.name} to="/shop" className="group block text-start">
            <div className="aspect-square overflow-hidden bg-[#EFE9DF]">
              <img src={product.image} alt={product.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
            </div>
            <h3 className="mt-3 text-[14px] font-semibold leading-5 text-[#171717]">{product.name}</h3>
            <p className="mt-0.5 text-[13px] text-[#6B5B4F]">{product.price}</p>
            <span className="mt-1 inline-flex bg-[#E3F0C0] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-[#3E4A25]">
              Wholesale price
            </span>
          </Link>
        ))}
      </div>
    </Container>
  </section>
);

export const HyperStudio: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="overflow-hidden bg-[#E7DED2]">
          <img src={hyperImg('home-iwt_1-v2.jpg')} alt="Two people behind a desk in the studio" loading="lazy" className="aspect-[4/3] w-full object-cover" />
        </div>
        <div className="text-start">
          <h2 className="font-heading text-[36px] font-semibold leading-[1.05] tracking-tight text-[#171717] md:text-[48px]">
            The creative minds behind our studio
          </h2>
          <p className="mt-4 max-w-md text-[14px] leading-7 text-[#6B5B4F]">
            We design and produce locally, keeping control over materials, comfort, and the details that matter.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[['Locally', 'Produced in New York'], ['4.8', 'Review Score'], ['50+', 'Products']].map(([value, label]) => (
              <div key={label} className="border-t border-[#D8CCBC] pt-3">
                <p className="font-heading text-[24px] font-semibold text-[#171717]">{value}</p>
                <p className="mt-1 text-[11px] leading-4 text-[#6B5B4F]">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Container>
  </section>
);

export const HyperQuote: React.FC = () => (
  <section className="w-full bg-[#EDF26B] py-12 text-[#171717] md:py-16">
    <Container>
      <div className="mx-auto max-w-4xl text-center">
        <p className="font-heading text-[26px] font-semibold leading-[1.25] md:text-[36px]">
          “The products are art, fun, a story, and a touch of magic behind what we do.”
        </p>
        <p className="mt-4 text-[12px] font-bold uppercase tracking-[0.18em]">Lina William</p>
      </div>
    </Container>
  </section>
);

export const HyperUnderTwoHundred: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-24">
    <Container>
      <div className="mb-7 flex items-end justify-between gap-4">
        <h2 className="font-heading text-[32px] font-semibold leading-tight tracking-tight text-[#171717] md:text-[44px]">
          The Bow Chairs Under $200
        </h2>
        <ArrowLink label="Shop the edit" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="overflow-hidden bg-[#E7DED2]">
          <img src={hyperImg('slider-w-multi-slide1-v2.jpg')} alt="Sage green channel sofa" loading="lazy" className="h-full aspect-square w-full object-cover" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          {underTwoHundred.map((product) => (
            <Link key={product.name} to="/shop" className="group block text-start">
              <div className="aspect-square overflow-hidden bg-[#EFE9DF]">
                <img src={product.image} alt={product.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              </div>
              <h3 className="mt-2 text-[13px] font-semibold text-[#171717]">{product.name}</h3>
              <p className="text-[12px] text-[#6B5B4F]">{product.price}</p>
            </Link>
          ))}
        </div>
      </div>
    </Container>
  </section>
);

export const HyperFeatures: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-12 md:py-16">
    <Container>
      <div className="mb-7 text-center">
        <h2 className="font-heading text-[30px] font-semibold tracking-tight text-[#171717] md:text-[38px]">
          This approach resulted in the beautiful structure
        </h2>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {features.map((feature) => (
          <div key={feature.title} className="border border-[#E3D8C9] bg-white p-3">
            <img src={feature.image} alt={feature.title} loading="lazy" className="aspect-square w-full object-cover" />
            <h3 className="mt-3 font-heading text-[20px] font-semibold text-[#171717]">{feature.title}</h3>
          </div>
        ))}
      </div>
    </Container>
  </section>
);

export const HyperGram: React.FC = () => (
  <section className="w-full bg-[#2233A8] py-12 text-white md:py-16">
    <Container>
      <div className="mb-7 text-center">
        <h2 className="font-heading text-[32px] font-semibold md:text-[40px]">We’re on Gram</h2>
        <a href="https://instagram.com" target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-[24px] items-center text-[12px] text-white/75 underline underline-offset-4">
          Follow us on Instagram
        </a>
      </div>
      <div className="grid grid-cols-2 gap-0 md:grid-cols-5">
        {gram.map((image, index) => (
          <a key={`${image}-${index}`} href="https://instagram.com" target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden">
            <img src={image} alt="Instagram post" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" />
          </a>
        ))}
      </div>
    </Container>
  </section>
);

export const HyperNewsletter: React.FC = () => (
  <section className="w-full bg-[#F5F1EA] py-16 md:py-20">
    <Container>
      <div className="mx-auto max-w-xl text-center">
        <h2 className="font-heading text-[30px] font-semibold text-[#171717] md:text-[38px]">Join Our Newsletter</h2>
        <p className="mt-2 text-[13px] text-[#6B5B4F]">Sign up to get 10% OFF your first order.</p>
        <form className="mx-auto mt-5 flex max-w-md items-center gap-2 border-b border-[#171717] pb-2">
          <input type="email" placeholder="Enter your email" className="min-w-0 flex-1 bg-transparent py-2 text-[13px] text-[#171717] outline-none placeholder:text-[#8A7A6A]" />
          <button type="button" className="inline-flex h-10 items-center justify-center rounded-full bg-[#171717] px-6 text-[11px] font-bold text-white">
            Subscribe
          </button>
        </form>
      </div>
    </Container>
  </section>
);
