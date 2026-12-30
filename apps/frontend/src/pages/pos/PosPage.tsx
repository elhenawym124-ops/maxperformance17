import React, { useState } from "react";
import { ShoppingCart } from "lucide-react";
import {
  usePosController,
  PosTopControlBar,
  PosCategoriesRibbon,
  PosProductsGrid,
  PosCartPanel,
  PosPaymentModal,
  PosReceiptModal,
  PosParkTableModal,
  PosShiftReportModal,
  PosVariantModal,
} from "./pos-page";
import ItemModifierModal from "./ItemModifierModal";

const PosPage: React.FC = () => {
  const {
    t,
    locale,
    loading,
    filtered,
    cart,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    isFullscreen,
    setIsFullscreen,
    categories,
    processing,
    showReceipt,
    setShowReceipt,
    showShiftReport,
    setShowShiftReport,
    showPayment,
    setShowPayment,
    lastOrder,
    shiftData,
    paymentMethod,
    setPaymentMethod,
    cashReceived,
    setCashReceived,
    splitCash,
    setSplitCash,
    splitCard,
    setSplitCard,
    searchRef,
    isCafe,
    modifierGroups,
    selectedProductForModifier,
    setSelectedProductForModifier,
    showModifierModal,
    setShowModifierModal,
    sizeProduct,
    setSizeProduct,
    discountType,
    setDiscountType,
    discountPercent,
    setDiscountPercent,
    rawSubtotal,
    discountAmount,
    tax,
    total,
    change,
    tabs,
    addToCart,
    handleModifierConfirm,
    updateQty,
    removeItem,
    clearCart,
    checkout,
    resetShift,
    handlePrintReceipt,
    handlePrintKitchenTicket,
    hasUnsentOrderItems,
  } = usePosController();

  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const cartItemCount = cart.reduce((sum, item) => sum + item.qty, 0);

  return (
    <div className="relative flex h-dvh md:h-screen bg-background text-foreground overflow-hidden font-sans select-none">
      {/* Products & Navigation Catalog Column */}
      <div className="flex-1 flex flex-col min-w-0 md:border-e border-border/80">
        <PosTopControlBar
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          searchRef={searchRef}
          isFullscreen={isFullscreen}
          setIsFullscreen={setIsFullscreen}
          showCafeTools={isCafe}
          t={t}
        />

        <PosCategoriesRibbon
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />

        <PosProductsGrid
          products={filtered}
          loading={loading}
          onAddToCart={addToCart}
          t={t}
        />

        <div className="md:hidden shrink-0 border-t border-border/70 bg-card p-2">
          <button
            type="button"
            aria-label="السلة"
            onClick={() => setMobileCartOpen(true)}
            className="w-full min-h-11 px-4 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg flex items-center justify-between gap-2 font-bold transition-all shadow-md active:scale-95 text-sm"
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="size-4 shrink-0" />
              <span className="font-mono tabular-nums px-1.5 py-0.5 rounded bg-primary-foreground/15 text-xs">
                {cartItemCount}
              </span>
            </span>
            <span className="flex items-center gap-1 tabular-nums">
              <span className="font-mono">{total.toLocaleString()}</span>
              <span>{t("pos.k_39")}</span>
            </span>
          </button>
        </div>
      </div>

      {/* Cart & Order Summary Panel */}
      <PosCartPanel
        mobileOpen={mobileCartOpen}
        onCloseMobile={() => setMobileCartOpen(false)}
        showCafeTools={isCafe}
        cart={cart}
        activeTabName={tabs.activeTabName}
        activeTabId={tabs.activeTabId}
        openTabs={tabs.openTabs}
        kotSuccessNotice={tabs.kotSuccessNotice}
        kotFiring={tabs.kotFiring}
        discountType={discountType}
        discountPercent={discountPercent}
        rawSubtotal={rawSubtotal}
        discountAmount={discountAmount}
        tax={tax}
        total={total}
        onOpenParkModal={() => tabs.setShowParkModal(true)}
        onClearCart={clearCart}
        onUnlinkTab={tabs.handleUnlinkTab}
        onRestoreTab={tabs.handleRestoreTab}
        onDeleteTab={tabs.handleDeleteTab}
        onUpdateQty={updateQty}
        onRemoveItem={removeItem}
        onSetDiscount={(type, pct) => {
          setDiscountType(type);
          setDiscountPercent(pct);
        }}
        onOpenShiftReport={() => setShowShiftReport(true)}
        onFireKitchenTicket={tabs.fireKitchenTicket}
        onOpenPayment={() => {
          setShowPayment(true);
          setCashReceived(Math.ceil(total));
        }}
        t={t}
      />

      {/* Payment Processing Modal */}
      <PosPaymentModal
        show={showPayment}
        onClose={() => setShowPayment(false)}
        total={total}
        paymentMethod={paymentMethod}
        setPaymentMethod={setPaymentMethod}
        cashReceived={cashReceived}
        setCashReceived={setCashReceived}
        splitCash={splitCash}
        setSplitCash={setSplitCash}
        splitCard={splitCard}
        setSplitCard={setSplitCard}
        change={change}
        processing={processing}
        onCheckout={async () => {
          if (await checkout()) setMobileCartOpen(false);
        }}
        t={t}
      />

      {/* Order Completed / Receipt Modal */}
      <PosReceiptModal
        show={showReceipt}
        lastOrder={lastOrder}
        onPrintReceipt={handlePrintReceipt}
        onPrintKitchenTicket={
          isCafe && hasUnsentOrderItems ? handlePrintKitchenTicket : undefined
        }
        onClose={() => setShowReceipt(false)}
        t={t}
      />

      {/* Cafe Table / Park Order Modal */}
      <PosParkTableModal
        show={tabs.showParkModal}
        onClose={() => tabs.setShowParkModal(false)}
        parkTableName={tabs.parkTableName}
        setParkTableName={tabs.setParkTableName}
        onParkCart={async (e) => {
          if (await tabs.handleParkCart(e)) setMobileCartOpen(false);
        }}
      />

      {/* End-of-Shift Report Modal */}
      <PosShiftReportModal
        show={showShiftReport}
        onClose={() => setShowShiftReport(false)}
        shiftData={shiftData}
        onResetShift={resetShift}
        locale={locale}
        t={t}
      />

      {/* Product Size Modal */}
      <PosVariantModal
        product={sizeProduct}
        onPick={(size) => {
          setSizeProduct(null);
          addToCart(size);
        }}
        onClose={() => setSizeProduct(null)}
      />

      {/* Item Modifiers Modal */}
      {showModifierModal && selectedProductForModifier && (
        <ItemModifierModal
          product={selectedProductForModifier}
          modifierGroups={modifierGroups}
          onClose={() => {
            setShowModifierModal(false);
            setSelectedProductForModifier(null);
          }}
          onConfirm={handleModifierConfirm}
        />
      )}
    </div>
  );
};

export default PosPage;
