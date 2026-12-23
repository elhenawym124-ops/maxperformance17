import React from "react";
import IncompleteCancelModal from "../components/IncompleteCancelModal";
import IncompleteOrdersContactModal from "./IncompleteOrdersContactModal";
import { IncompleteConvertModal } from "./IncompleteConvertModal";
import type { IncompleteOrder } from "../incompleteUtils";
import { getCustomerName, getCustomerContact } from "../incompleteUtils";

export interface IncompleteOrdersModalsProps {
  confirmConvertCartId: string | null;
  orders: IncompleteOrder[];
  convertingCartId: string | null;
  onConfirmConvert: (overridePayload?: Record<string, unknown>) => void | Promise<void>;
  onCancelConvert: () => void;
  contactCartId: string | null;
  contactMethod: string;
  contactResult: string;
  contactNote: string;
  savingContact: boolean;
  onCloseContact: () => void;
  onMethodChange: (method: string) => void;
  onResultChange: (result: string) => void;
  onNoteChange: (note: string) => void;
  onSaveContact: () => void;
  cancelModalOpen: boolean;
  selectedCancelOrder: IncompleteOrder | null;
  onCloseCancelModal: () => void;
  onCancelSuccess: () => void;
}

export const IncompleteOrdersModals: React.FC<IncompleteOrdersModalsProps> = ({
  confirmConvertCartId,
  orders,
  convertingCartId,
  onConfirmConvert,
  onCancelConvert,
  contactCartId,
  contactMethod,
  contactResult,
  contactNote,
  savingContact,
  onCloseContact,
  onMethodChange,
  onResultChange,
  onNoteChange,
  onSaveContact,
  cancelModalOpen,
  selectedCancelOrder,
  onCloseCancelModal,
  onCancelSuccess,
}) => {
  const convertOrder = confirmConvertCartId
    ? orders.find((o) => o.cartId === confirmConvertCartId) || null
    : null;

  return (
    <>
      <IncompleteConvertModal
        open={Boolean(confirmConvertCartId)}
        order={convertOrder}
        converting={convertingCartId === confirmConvertCartId}
        onClose={onCancelConvert}
        onConvert={onConfirmConvert}
      />

      <IncompleteOrdersContactModal
        open={Boolean(contactCartId)}
        onClose={onCloseContact}
        contactMethod={contactMethod}
        onMethodChange={onMethodChange}
        contactResult={contactResult}
        onResultChange={onResultChange}
        contactNote={contactNote}
        onNoteChange={onNoteChange}
        savingContact={savingContact}
        onSave={onSaveContact}
      />

      <IncompleteCancelModal
        open={cancelModalOpen}
        cartId={selectedCancelOrder?.cartId || null}
        customerName={
          selectedCancelOrder
            ? getCustomerName(selectedCancelOrder.checkoutData)
            : null
        }
        customerPhone={
          selectedCancelOrder
            ? getCustomerContact(selectedCancelOrder.checkoutData)?.phone
            : null
        }
        cartTotal={selectedCancelOrder?.total}
        onClose={onCloseCancelModal}
        onSuccess={onCancelSuccess}
      />
    </>
  );
};

export default IncompleteOrdersModals;
