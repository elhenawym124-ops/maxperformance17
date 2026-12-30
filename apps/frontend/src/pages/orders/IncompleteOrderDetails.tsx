import React from "react";
import { useTranslation } from "react-i18next";
import { getDirection } from "../../i18n";
import { useParams, useNavigate } from "react-router-dom";
import { RotateCw, AlertCircle } from "lucide-react";
import { useCurrency } from "../../hooks/useCurrency";
import { useDateFormat } from "../../hooks/useDateFormat";
import IncompleteCancelModal from "./components/IncompleteCancelModal";
import { IncompleteConvertModal } from "./incomplete/IncompleteConvertModal";
import OrderAttributionCard from "./components/OrderAttributionCard";
import OrderSessionDetailsCard from "./components/OrderSessionDetailsCard";
import { IncompleteActionBar } from "./incomplete/IncompleteActionBar";
import { IncompleteOrdersContactModal } from "./incomplete/IncompleteOrdersContactModal";
import { IncompleteCustomerEditModal } from "./incomplete/IncompleteCustomerEditModal";
import { IncompleteCustomerCard } from "./incomplete/IncompleteCustomerCard";
import { IncompleteCartItemsCard } from "./incomplete/IncompleteCartItemsCard";
import { IncompleteReasonCard } from "./incomplete/IncompleteReasonCard";
import { IncompleteCheckoutMetadataCard } from "./incomplete/IncompleteCheckoutMetadataCard";
import { IncompleteCommunicationTimeline } from "./incomplete/IncompleteCommunicationTimeline";
import { useIncompleteOrderDetailsData } from "./incomplete/useIncompleteOrderDetailsData";
import { InOrderCompany } from "../../components/orders/InOrderCompany";
import { OrderDetailsNotFound } from "./components/OrderDetailsNotFound";

export const IncompleteOrderDetails: React.FC = () => {
  const { t } = useTranslation();
  const { formatPrice } = useCurrency();
  const { formatDate } = useDateFormat();
  const { cartId } = useParams();
  const navigate = useNavigate();
  const decodedCartId = cartId ? decodeURIComponent(cartId) : "";

  const {
    order,
    loading,
    error,
    converting,
    sendingWhatsApp,
    showConfirm,
    setShowConfirm,
    cancelModalOpen,
    setCancelModalOpen,
    contactModalOpen,
    setContactModalOpen,
    contactMethod,
    setContactMethod,
    contactResult,
    setContactResult,
    contactNote,
    setContactNote,
    savingContact,
    handleLogContact,
    editOverridesMode,
    setEditOverridesMode,
    customerOverrides,
    setCustomerOverrides,
    openEdit,
    canShowAttribution,
    customerInfo,
    shippingInfo,
    checkoutMetadata,
    lastActivity,
    expiry,
    whatsappUrl,
    handleConvertToOrder,
    handleSendStoreWhatsApp,
    retry,
    lang,
  } = useIncompleteOrderDetailsData(decodedCartId);

  return (
    <div
      className="w-full px-0 sm:px-6 lg:px-8 py-2 sm:py-6 pb-8"
      dir={getDirection()}
    >
      <IncompleteActionBar
        cartId={order?.cartId || decodedCartId}
        status={order?.status}
        lastActivity={lastActivity}
        totalLabel={order ? formatPrice(order.total || 0) : undefined}
        hasOrder={Boolean(order)}
        converting={converting}
        formatDate={formatDate}
        onBack={() => navigate("/orders/incomplete")}
        onConvertToOrder={() => setShowConfirm(true)}
        onLogContact={() => setContactModalOpen(true)}
        onOpenCancelModal={() => setCancelModalOpen(true)}
      />

      {loading ? (
        <div className="flex items-center justify-center min-h-[50dvh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-8 text-center shadow-xs">
          <AlertCircle className="w-8 h-8 text-destructive mx-auto mb-2" />
          <p className="text-xs font-semibold text-destructive">{error}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-card px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>{t("orders.incompleteRetry", { defaultValue: "إعادة المحاولة" })}</span>
          </button>
        </div>
      ) : order ? (
        <>
          {order.billingHold && (
            <div className="mt-4 rounded-lg border border-warning/30 bg-warning/5 px-3.5 py-2.5 text-xs text-warning dark:text-warning">
              {t("orders.incompleteBillingHoldNotice", {
                defaultValue:
                  "المتجر معلّق مؤقتًا — بيانات العميل مقنّعة (***) لتعليق الفوترة. يمكن للعميل إكمال الطلب لكن لا يمكن التحويل.",
              })}
            </div>
          )}
          <div className="mt-4 sm:mt-8 grid grid-cols-1 gap-4 sm:gap-6 lg:grid-flow-col-dense lg:grid-cols-3">
          {/* العمود الرئيسي: المنتجات + سبب الترك + بيانات الشيك آوت */}
          <div className="order-2 lg:order-none space-y-4 sm:space-y-6 lg:col-span-2">
            <IncompleteCartItemsCard
              items={order.items}
              itemsCount={order.itemsCount}
              cartId={order.cartId}
              total={order.total || 0}
              checkoutData={order.checkoutData as Record<string, unknown> | undefined}
              formatPrice={formatPrice}
            />

            {order.abandonReason?.code && (
              <IncompleteReasonCard reason={order.abandonReason} t={t} />
            )}

            <IncompleteCheckoutMetadataCard
              order={order}
              checkoutMetadata={checkoutMetadata}
              expiry={expiry}
              formatDate={formatDate}
            />
          </div>

          {/* العمود الجانبي: العميل + المتابعة + الجلسة + المصدر */}
          <div className="contents lg:block lg:col-span-1 lg:space-y-6">
            <IncompleteCustomerCard
              customerInfo={customerInfo}
              shippingInfo={shippingInfo}
              cartId={order.cartId}
              whatsappUrl={whatsappUrl}
              sendingWhatsApp={sendingWhatsApp}
              onSendStoreWhatsApp={handleSendStoreWhatsApp}
              onEdit={() => openEdit("contact")}
              onEditShipping={() => openEdit("shipping")}
            />

            <IncompleteCommunicationTimeline
              contactLogs={order.contactLogs}
              whatsappLogs={order.whatsappLogs}
              lang={lang}
            />

            <OrderSessionDetailsCard
              sessionDetails={order.sessionDetails || order.checkoutData?.sessionDetails}
              firstOrderInfo={order.firstOrderInfo}
              customerPhone={customerInfo.phone}
              createdAt={order.checkoutStartedAt || order.updatedAt}
              orderGovernorate={order.checkoutData?.governorate}
              orderCity={order.checkoutData?.city}
            />

            {canShowAttribution && order.attribution && (
              <OrderAttributionCard
                order={{ metadata: { attribution: order.attribution } }}
              />
            )}
          </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-border/70 bg-card p-8 text-center text-xs text-muted-foreground shadow-xs">
          {t("orders.incompleteNoDetails", { defaultValue: "لا توجد تفاصيل متاحة" })}
        </div>
      )}

      <IncompleteConvertModal
        open={showConfirm}
        order={
          order
            ? {
                id: order.cartId || decodedCartId,
                cartId: order.cartId || decodedCartId,
                items: order.items,
                checkoutData: order.checkoutData as Record<string, any> | undefined,
                total: order.total,
              }
            : null
        }
        converting={converting}
        initialOverrides={customerOverrides}
        onClose={() => setShowConfirm(false)}
        onConvert={handleConvertToOrder}
      />

      <IncompleteOrdersContactModal
        open={contactModalOpen}
        onClose={() => setContactModalOpen(false)}
        contactMethod={contactMethod}
        onMethodChange={setContactMethod}
        contactResult={contactResult}
        onResultChange={setContactResult}
        contactNote={contactNote}
        onNoteChange={setContactNote}
        savingContact={savingContact}
        onSave={handleLogContact}
      />

      <IncompleteCustomerEditModal
        mode={editOverridesMode}
        value={customerOverrides}
        onChange={setCustomerOverrides}
        onClose={() => setEditOverridesMode(null)}
        onSave={() => setEditOverridesMode(null)}
      />

      <IncompleteCancelModal
        open={cancelModalOpen}
        cartId={decodedCartId || null}
        customerName={customerInfo.name || null}
        customerPhone={customerInfo.phone || null}
        cartTotal={order?.total}
        onClose={() => setCancelModalOpen(false)}
        onSuccess={() => {
          navigate("/orders/incomplete");
        }}
      />
    </div>
  );
};

const IncompleteOrderDetailsPage: React.FC = () => (
  <InOrderCompany notFound={<OrderDetailsNotFound />}>
    <IncompleteOrderDetails />
  </InOrderCompany>
);

export default IncompleteOrderDetailsPage;
