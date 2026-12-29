import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { formatCount, formatMoney } from "./format";
import type { DashboardTopProduct } from "./types";

type Props = { products: DashboardTopProduct[]; currency?: string | null };

export function TopProducts({ products, currency }: Props) {
  const { t: translate } = useTranslation();
  const t = translate as (key: string) => string;
  const navigate = useNavigate();

  return (
    <section className="p-4 sm:p-5" aria-label={t("companyDashboard.rangeStats.topProducts")}>
      <h2 className="mb-2 text-sm font-semibold text-foreground">{t("companyDashboard.rangeStats.topProducts")}</h2>
      {products.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("companyDashboard.rangeStats.noTopProducts")}</p>
      ) : (
        <ol className="-mx-2">
          {products.map((product, index) => (
            <li key={product.id ?? product.name}>
              <button
                type="button"
                disabled={!product.id}
                onClick={() => navigate(`/products/${product.id}`)}
                className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-start text-sm transition-colors enabled:hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-foreground">{product.name}</span>
                <span className="shrink-0 text-end">
                  <span className="block font-semibold tabular-nums text-foreground">
                    {formatCount(product.quantity)} {t("companyDashboard.rangeStats.itemsUnit")}
                  </span>
                  {product.revenue != null && (
                    <span className="block text-[11px] tabular-nums text-muted-foreground">{formatMoney(product.revenue, currency)}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
