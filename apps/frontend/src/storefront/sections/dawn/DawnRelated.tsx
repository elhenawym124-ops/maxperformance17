import React from "react";
import { useProducts } from "../../hooks/useProducts";
import { DawnProductCard, useDawnText } from "./DawnProductCard";
import "./dawn.css";

type DawnRelatedProps = {
  section?: { variant?: string };
  settings?: Record<string, unknown>;
};

export const DawnRelated: React.FC<DawnRelatedProps> = ({ settings }) => {
  const { dir, t } = useDawnText();
  const { products } = useProducts({ limit: 8 });
  const title =
    typeof settings?.["title"] === "string" && String(settings["title"]).trim()
      ? String(settings["title"])
      : t("ممكن يعجبك", "You may also like");

  if (!products.length) return null;

  return (
    <section className="dawn-home dawn-section" dir={dir} aria-label={title}>
      <div className="dawn-wrap">
        <h2 className="dawn-h2" style={{ marginBottom: 24 }}>
          {title}
        </h2>
        <div className="dawn-grid dawn-grid--four">
          {products.slice(0, 4).map((product) => (
            <DawnProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
};

export default DawnRelated;
