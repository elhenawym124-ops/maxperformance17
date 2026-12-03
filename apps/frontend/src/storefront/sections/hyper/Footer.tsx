import React from 'react';
import { Link } from 'react-router-dom';
import { hyperImg } from './data';

const FooterColumn: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <div className="text-start">
    <h3 className="font-heading text-[15px] font-bold text-[#171717]">{title}</h3>
    <div className="mb-4 mt-2 h-[2px] w-8 bg-[#171717]" />
    {children}
  </div>
);

export const HyperFooter: React.FC = () => (
  <footer className="w-full border-t border-[#E3D8C9] bg-[#F5F1EA] text-[#6B5B4F]">
    <div className="mx-auto max-w-[1425px] px-4 py-12 md:px-6 md:py-14">
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.35fr_1.1fr_0.8fr_0.8fr_0.8fr] lg:gap-7">
        <div className="space-y-4 text-start">
          <Link to="/" className="inline-flex items-center gap-2 text-[#171717]">
            <span className="font-heading text-[26px] font-bold leading-none tracking-tight">HYPER</span>
          </Link>
          <p className="max-w-xs text-[12px] leading-6">
            Curated furniture for slow living — honest materials, calm silhouettes, and pieces that age well.
          </p>
          <ul className="space-y-2 text-[12px]">
            <li>123 Greene Street, New York</li>
            <li>hello@hyper-furniture.com</li>
            <li dir="ltr">+1 (004) 332-1337</li>
          </ul>
        </div>

        <FooterColumn title="Recent Posts">
          <div className="space-y-3">
            {[
              { title: 'A companion for extra sleeping', date: '27 July 2026', image: hyperImg('multicolumn-2-v2.jpg') },
              { title: 'Outdoor seating collection', date: '18 July 2026', image: hyperImg('multicolumn-3-v2.jpg') },
            ].map((post) => (
              <Link key={post.title} to="/shop" className="flex items-start gap-3 border-b border-[#E3D8C9] pb-3 last:border-b-0">
                <img src={post.image} alt={post.title} loading="lazy" className="h-14 w-14 shrink-0 object-cover" />
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold leading-5 text-[#171717]">{post.title}</span>
                  <span className="mt-0.5 block text-[10px] uppercase tracking-[0.08em]">{post.date}</span>
                </span>
              </Link>
            ))}
          </div>
        </FooterColumn>

        <FooterColumn title="Our Stores">
          <ul className="space-y-2 text-[12px]">
            {['New York', 'London', 'Paris', 'Tokyo', 'Los Angeles'].map((city) => (
              <li key={city}>
                <Link to="/contact" className="inline-flex min-h-[24px] items-center hover:text-[#171717]">{city}</Link>
              </li>
            ))}
          </ul>
        </FooterColumn>

        <FooterColumn title="Useful Links">
          <ul className="space-y-2 text-[12px]">
            {['Instagram Profile', 'Privacy Policy', 'Terms & Conditions', 'Contact Us', 'Latest News'].map((label) => (
              <li key={label}>
                <Link to="/contact" className="inline-flex min-h-[24px] items-center hover:text-[#171717]">{label}</Link>
              </li>
            ))}
          </ul>
        </FooterColumn>

        <FooterColumn title="Footer Menu">
          <ul className="space-y-2 text-[12px]">
            {['New Collection', 'Women Dresses', 'Contact Us', 'Latest News', 'Purchase Theme'].map((label) => (
              <li key={label}>
                <Link to="/shop" className="inline-flex min-h-[24px] items-center hover:text-[#171717]">{label}</Link>
              </li>
            ))}
          </ul>
        </FooterColumn>
      </div>
    </div>

    <div className="border-t border-[#E3D8C9]">
      <div className="mx-auto flex max-w-[1425px] flex-col items-center justify-between gap-3 px-4 py-5 text-[11px] md:flex-row md:px-6">
        <p>© HYPER 2026. All rights reserved.</p>
        <div className="flex items-center gap-2">
          {['VISA', 'Mastercard', 'AMEX', 'PayPal'].map((label) => (
            <span key={label} className="inline-flex h-6 items-center border border-[#D8CCBC] bg-white px-2 text-[9px] font-bold text-[#171717]">
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  </footer>
);
