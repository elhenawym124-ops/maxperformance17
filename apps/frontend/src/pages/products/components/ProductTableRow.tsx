import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Product,
  getStockStatus,
  getStockStatusColor,
  getStockStatusDotColor,
  getStockStatusText,
} from "./ProductsTypes";
import {
  EllipsisHorizontalIcon,
  PencilSquareIcon,
  CheckCircleIcon,
  XCircleIcon,
  EyeIcon,
  PencilIcon,
  DocumentDuplicateIcon,
  TrashIcon,
  PhotoIcon,
  EyeSlashIcon,
  PaperAirplaneIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";
import {
  canApprove,
  canPublish,
  canReject,
  canSubmitReview,
  canUnpublish,
  getWorkflowStatusColor,
  getWorkflowStatusDotColor,
  getWorkflowStatusLabel,
} from "../utils/workflow";
import { getImageUrl } from "../../../utils/imageUrl";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "../../../components/ui/dropdown-menu";

type WorkflowAction =
  | "save_draft"
  | "submit_review"
  | "approve"
  | "reject"
  | "publish"
  | "unpublish";

interface ProductTableRowProps {
  product: Product;
  selected: boolean;
  canSelect: boolean;
  onSelect: (id: string) => void;
  formatPrice: (price: number) => string;
  formatDate: (date: Date) => string;
  getStorefrontUrl: (product: Pick<Product, "id" | "slug" | "workflow"> | string) => string;
  prepareStorefrontContext: () => void;
  isEditing: boolean;
  editPrice: string;
  editStock: string;
  editSku: string;
  onEditPriceChange: (value: string) => void;
  onEditStockChange: (value: string) => void;
  onEditSkuChange: (value: string) => void;
  onSaveQuickEdit: (id: string) => void;
  onCancelQuickEdit: () => void;
  onStartQuickEdit: (product: Product) => void;
  onDuplicate: (product: Product) => void;
  duplicatingProductId: string | null;
  workflowLoadingId: string | null;
  onWorkflowAction: (product: Product, action: WorkflowAction) => void;
  canManageWorkflow: boolean;
  canSubmitReviewWorkflow: boolean;
  canDelete: boolean;
  onDelete: (id: string) => void;
}

const ProductTableRow: React.FC<ProductTableRowProps> = ({
  product,
  selected,
  canSelect,
  onSelect,
  formatPrice,
  formatDate,
  getStorefrontUrl,
  prepareStorefrontContext,
  isEditing,
  editPrice,
  editStock,
  editSku,
  onEditPriceChange,
  onEditStockChange,
  onEditSkuChange,
  onSaveQuickEdit,
  onCancelQuickEdit,
  onStartQuickEdit,
  onDuplicate,
  duplicatingProductId,
  workflowLoadingId,
  onWorkflowAction,
  canManageWorkflow,
  canSubmitReviewWorkflow,
  canDelete,
  onDelete,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = Boolean(i18n.language && i18n.language.startsWith("en"));

  const stockStatus = getStockStatus(product);
  const isVariableProduct = product.productType === "variable";
  const isWorkflowBusy = workflowLoadingId === product.id;
  const workflowLabel = getWorkflowStatusLabel(product.workflow.status, product.workflow, isEn);
  const canEditStock =
    product.merchantContext?.canEditStock !== false &&
    product.inventorySnapshot?.canEditStock !== false;
  const stockLocationLabel =
    product.inventorySnapshot?.stockLocationLabel ||
    product.merchantContext?.stockLocationLabel;
  const hasImage = !!(product.mainImage || (product.images && product.images.length > 0));
  const [imageError, setImageError] = useState(false);

  const quantityOffersTooltip = React.useMemo(() => {
    if (!product.hasQuantityOffers) return "";
    if (product.quantityOffers && product.quantityOffers.length > 0) {
      const summary = product.quantityOffers
        .slice(0, 3)
        .map((o) =>
          o.buyText ||
          (isEn
            ? `${o.quantity} pcs for ${o.unitPrice}`
            : `${o.quantity} قطع بسعر ${o.unitPrice}`)
        )
        .join(" | ");
      return isEn
        ? `Quantity Offers: ${summary}${product.quantityOffers.length > 3 ? "..." : ""} (click to edit)`
        : `عروض الكميات: ${summary}${product.quantityOffers.length > 3 ? "..." : ""} (انقر للتعديل)`;
    }
    return isEn
      ? "This product has active quantity offers or volume discounts (click to edit)"
      : `يحتوي هذا المنتج على عروض كميات أو خصومات حجمية نشطة (انقر للتعديل)`;
  }, [product, isEn]);

  const openStorefront = () => {
    prepareStorefrontContext();
    window.open(getStorefrontUrl(product), "_blank", "noopener,noreferrer");
  };

  const actionBtn =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-border dark:hover:border-border hover:bg-muted dark:hover:bg-muted text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground transition-all duration-150 active:scale-[0.94]";
  const renderWorkflowMenuItems = () => {
    if (canSubmitReviewWorkflow && canSubmitReview(product.workflow)) {
      return (
        <DropdownMenuItem
          onSelect={() => onWorkflowAction(product, "submit_review")}
          disabled={isWorkflowBusy}
          className="text-warning focus:text-warning"
        >
          <PaperAirplaneIcon className="h-4 w-4 me-2" />
          {isEn ? "Submit for review" : "إرسال للمراجعة"}
        </DropdownMenuItem>
      );
    }

    if (canManageWorkflow && (canApprove(product.workflow) || canReject(product.workflow))) {
      return (
        <>
          <DropdownMenuItem
            onSelect={() => onWorkflowAction(product, "approve")}
            disabled={isWorkflowBusy}
            className="text-success focus:text-success"
          >
            <CheckCircleIcon className="h-4 w-4 me-2" />
            {isEn ? "Approve" : "اعتماد"}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => onWorkflowAction(product, "reject")}
            disabled={isWorkflowBusy}
            className="text-destructive focus:text-destructive"
          >
            <XCircleIcon className="h-4 w-4 me-2" />
            {isEn ? "Reject" : "رفض"}
          </DropdownMenuItem>
        </>
      );
    }

    if (canManageWorkflow && canPublish(product.workflow)) {
      return (
        <DropdownMenuItem
          onSelect={() => onWorkflowAction(product, "publish")}          disabled={isWorkflowBusy}
          className="text-success focus:text-success"
        >
          <CheckCircleIcon className="h-4 w-4 me-2" />
          {isEn ? "Publish" : "نشر"}
        </DropdownMenuItem>
      );
    }

    if (canManageWorkflow && canUnpublish(product.workflow)) {
      return (
        <DropdownMenuItem
          onSelect={() => onWorkflowAction(product, "unpublish")}
          disabled={isWorkflowBusy}
          className="text-warning focus:text-warning"
        >
          <XCircleIcon className="h-4 w-4 me-2" />
          {isEn ? "Unpublish" : "إلغاء النشر"}
        </DropdownMenuItem>
      );
    }

    return null;
  };

  return (
    <tr
      className={`hover:bg-zinc-50/70 dark:hover:bg-muted transition-colors ${selected ? "/70/70bg-muted dark:bg-muted" : ""}`}
    >
      {canSelect && (
        <td className="px-4 py-2">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onSelect(product.id)}
            onClick={(e) => e.stopPropagation()}
            className="h-4 w-4 text-foreground dark:text-muted-foreground focus:ring-border dark:focus:ring-border border-border dark:border-border rounded dark:bg-muted"
          />
        </td>
      )}
      <td className="px-4 py-2 whitespace-nowrap">
        <div className="flex items-center gap-3">
          <a
            href={getStorefrontUrl(product)}
            onClick={prepareStorefrontContext}
            className="flex-shrink-0 h-14 w-14 relative hover:opacity-90 transition-opacity"
          >
            {hasImage && !imageError ? (
              <img
                src={getImageUrl(product.mainImage || product.images[0], "thumbnail") || ""}
                alt={product.name}
                loading="lazy"
                decoding="async"
                className="h-14 w-14 rounded-lg object-cover shadow-2xs border border-border dark:border-border"
                onError={() => setImageError(true)}
              />
            ) : (
              <div className="h-14 w-14 rounded-lg bg-muted dark:bg-muted flex items-center justify-center border border-border dark:border-border">
                <PhotoIcon className="h-6 w-6 text-muted-foreground" />
              </div>
            )}
          </a>
          <div className="flex flex-col gap-0.5 min-w-0">
            <a
              href={getStorefrontUrl(product)}
              onClick={prepareStorefrontContext}
              className="text-xs sm:text-sm font-semibold text-foreground dark:text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground transition-colors truncate max-w-xs block"
            >
              {product.name}
            </a>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-muted-foreground dark:text-muted-foreground font-medium">{product.category}</span>
              {product.hasQuantityOffers && (
                <button
                  type="button"
                  onClick={() =>
                    window.open(
                      `/products/${product.id}/edit?tab=quantity-offers`,
                      "_blank",
                      "noopener,noreferrer",
                    )
                  }
                  title={quantityOffersTooltip}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-success/10 text-success border border-success/20 hover:bg-success/20 transition-colors shadow-2xs"
                >
                  <SparklesIcon className="h-2.5 w-2.5 text-success dark:text-success" />
                  <span>{isEn ? "Volume" : "عروض كميات"}</span>
                  {product.quantityOffersCount ? (
                    <span className="font-mono text-[9px] tabular-nums">
                      ({product.quantityOffersCount})
                    </span>
                  ) : null}
                </button>
              )}
            </div>
          </div>
        </div>
      </td>
      <td className="px-4 py-2 whitespace-nowrap">
        <div className="flex flex-col gap-0.5">
          <span
            className={`inline-flex w-fit items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${
              isVariableProduct
                ? "bg-muted dark:bg-muted text-foreground dark:text-muted-foreground border-border dark:border-border"
                : "bg-muted dark:bg-muted text-foreground dark:text-muted-foreground border-border dark:border-border"
            }`}
          >
            {isVariableProduct ? (isEn ? "Variable" : "متغيرات") : (isEn ? "Simple" : "بسيط")}
          </span>
          {isVariableProduct && (
            <span className="text-[10px] font-mono tabular-nums text-muted-foreground dark:text-muted-foreground">
              {product.variantsCount} {isEn ? (product.variantsCount === 1 ? "variant" : "variants") : "متغير"}
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-2 whitespace-nowrap">
        {isEditing ? (
          <input
            type="text"
            value={editSku}
            onChange={(e) => onEditSkuChange(e.target.value)}
            className="w-28 px-2 py-1 border border-border dark:border-border dark:bg-muted dark:text-white rounded text-xs font-mono"
            placeholder="SKU"
            dir="ltr"
          />
        ) : (
          <span className="text-xs font-mono text-foreground dark:text-muted-foreground" dir="ltr">
            {product.sku || <span className="text-muted-foreground">-</span>}
          </span>
        )}
      </td>
      <td className="px-4 py-2 whitespace-nowrap">
        {isEditing ? (
          <input
            type="number"
            value={editPrice}
            onChange={(e) => onEditPriceChange(e.target.value)}
            className="w-24 px-2 py-1 border border-border dark:border-border dark:bg-muted dark:text-white rounded text-xs font-mono tabular-nums"
          />
        ) : (
          <>
            <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-foreground dark:text-muted-foreground">{formatPrice(product.price)}</div>
            {product.comparePrice && (
              <div className="text-[11px] font-mono tabular-nums text-muted-foreground line-through">{formatPrice(product.comparePrice)}</div>
            )}
          </>
        )}
      </td>
      <td className="px-4 py-2 whitespace-nowrap">
        {isEditing && canEditStock ? (
          <input
            type="number"
            value={editStock}
            onChange={(e) => onEditStockChange(e.target.value)}
            className="w-20 px-2 py-1 border border-border dark:border-border dark:bg-muted dark:text-white rounded text-xs font-mono tabular-nums"
          />
        ) : (
          <div className="flex flex-col gap-1">
            <div className="text-xs font-mono tabular-nums font-semibold text-foreground dark:text-muted-foreground">{product.stock} {isEn ? "pcs" : "قطعة"}</div>
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-medium rounded-md w-fit ${getStockStatusColor(stockStatus)}`}>
              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${getStockStatusDotColor(stockStatus)}`} />
              {getStockStatusText(stockStatus, isEn)}
            </span>
            {!canEditStock && stockLocationLabel && (
              <div className="text-[10px] font-medium text-warning dark:text-warning font-mono">
                {stockLocationLabel}
              </div>
            )}
          </div>
        )}
      </td>
      <td className="px-4 py-2 whitespace-nowrap">
        <div className="flex flex-col gap-1">
          <span
            className={`inline-flex items-center px-2 py-0.5 text-[10px] font-medium rounded-md w-fit ${getWorkflowStatusColor(
              product.workflow.status,
              product.workflow,
            )}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${getWorkflowStatusDotColor(product.workflow.status, product.workflow)}`} />
            {workflowLabel}
          </span>
          {product.isHidden && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-md bg-muted text-foreground dark:bg-muted dark:text-muted-foreground w-fit">
              <EyeSlashIcon className="h-3 w-3" />
              {isEn ? "Hidden" : "مخفي"}
            </span>
          )}
          {product.workflow.rejectionReason && (
            <span className="max-w-[180px] truncate text-[10px] text-destructive font-mono">
              {isEn ? "Reason: " : "السبب: "}{product.workflow.rejectionReason}
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-2 whitespace-nowrap text-xs">
        <div className="flex flex-col">
          <span className="font-medium text-foreground dark:text-muted-foreground truncate max-w-[140px]">
            {product.lastModifiedBy?.userName || "—"}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground dark:text-muted-foreground">
            {formatDate(product.lastModifiedBy?.updatedAt ? new Date(product.lastModifiedBy.updatedAt) : product.updatedAt)}
          </span>
        </div>
      </td>
      <td className="px-4 py-2 whitespace-nowrap text-xs font-medium">
        <div className="flex items-center gap-1">
          {isEditing ? (
            <>
              <button
                onClick={() => onSaveQuickEdit(product.id)}
                className={`${actionBtn} text-success hover:text-success`}
                aria-label={isEn ? "Save" : "حفظ"}
                title={isEn ? "Save" : "حفظ"}
              >
                <CheckCircleIcon className="h-4 w-4" />
              </button>
              <button
                onClick={onCancelQuickEdit}
                className={`${actionBtn} text-destructive hover:text-destructive`}
                aria-label={isEn ? "Cancel" : "إلغاء"}
                title={isEn ? "Cancel" : "إلغاء"}
              >
                <XCircleIcon className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => window.open(`/products/${product.id}/edit`, "_blank", "noopener,noreferrer")}
                className={`${actionBtn} text-primary hover:text-primary`}
                aria-label={isEn ? "Edit" : "تعديل"}
                title={isEn ? "Edit" : "تعديل"}
              >
                <PencilIcon className="h-3.5 w-3.5" />
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className={`${actionBtn}`}
                    aria-label={isEn ? "More actions" : "إجراءات أخرى"}
                    title={isEn ? "More actions" : "إجراءات أخرى"}
                  >
                    <EllipsisHorizontalIcon className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuItem onSelect={openStorefront}>
                    <EyeIcon className="h-4 w-4 me-2 text-muted-foreground" />
                    {product.isActive ? (isEn ? "View in store" : "عرض في المتجر") : (isEn ? "Preview before publishing" : "معاينة قبل النشر")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onStartQuickEdit(product)}>
                    <PencilSquareIcon className="h-4 w-4 me-2 text-muted-foreground" />
                    {isEn ? "Quick Edit" : "تعديل سريع"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => onDuplicate(product)}
                    disabled={!!duplicatingProductId}
                  >
                    <DocumentDuplicateIcon className="h-4 w-4 me-2 text-muted-foreground" />
                    {duplicatingProductId === product.id ? (isEn ? "Duplicating..." : "جاري النسخ...") : (isEn ? "Duplicate" : "نسخ")}
                  </DropdownMenuItem>
                  {renderWorkflowMenuItems()}
                  {canDelete && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => onDelete(product.id)}
                        className="text-destructive focus:text-destructive focus:bg-destructive/10"
                      >
                        <TrashIcon className="h-4 w-4 me-2" />
                        {isEn ? "Delete" : "حذف"}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </td>
    </tr>
  );
};

export default React.memo(ProductTableRow);

