import React from "react";
import { Link } from "react-router-dom";
import { Icon } from "./OceanwpStoreIcon";

export const OceanwpStorePageHeader: React.FC<{
  title: string;
  subtitle?: string;
  home: string;
  trail: Array<{ label: string; to?: string }>;
  href: (route: string) => string;
}> = ({ title, subtitle, home, trail, href }) => (
  <div className="page-header">
    <div className="container page-header__inner">
      <div className="page-header__copy">
        <h1 className="page-header__title">{title}</h1>
        {subtitle ? <p className="page-header__subtitle">{subtitle}</p> : null}
      </div>
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to={href("/")}>
          <Icon name="home" /> {home}
        </Link>
        {trail.map((item, index) => (
          <React.Fragment key={`${item.label}-${index}`}>
            <span className="breadcrumbs__sep">›</span>
            {item.to ? <Link to={href(item.to)}>{item.label}</Link> : <span>{item.label}</span>}
          </React.Fragment>
        ))}
      </nav>
    </div>
  </div>
);
