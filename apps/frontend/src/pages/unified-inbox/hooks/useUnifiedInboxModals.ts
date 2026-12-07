import { useCallback, useState } from 'react';
import type { UnifiedMessage } from '../types/unifiedInboxTypes';

export interface InboxModalState {
  showQuickOrder: boolean;
  showTextGallery: boolean;
  showImageGallery: boolean;
  showForwardModal: boolean;
  forwardMessage: UnifiedMessage | null;
  openQuickOrder: () => void;
  closeQuickOrder: () => void;
  openTextGallery: () => void;
  closeTextGallery: () => void;
  openImageGallery: () => void;
  closeImageGallery: () => void;
  openForward: (message: UnifiedMessage) => void;
  closeForward: () => void;
  closeAll: () => void;
}

/** Page-local modal/lightbox state for the unified inbox shell. */
export const useUnifiedInboxModals = (): InboxModalState => {
  const [showQuickOrder, setShowQuickOrder] = useState(false);
  const [showTextGallery, setShowTextGallery] = useState(false);
  const [showImageGallery, setShowImageGallery] = useState(false);
  const [showForwardModal, setShowForwardModal] = useState(false);
  const [forwardMessage, setForwardMessage] = useState<UnifiedMessage | null>(
    null,
  );

  const closeAll = useCallback(() => {
    setShowQuickOrder(false);
    setShowTextGallery(false);
    setShowImageGallery(false);
    setShowForwardModal(false);
  }, []);

  return {
    showQuickOrder,
    showTextGallery,
    showImageGallery,
    showForwardModal,
    forwardMessage,
    openQuickOrder: useCallback(() => setShowQuickOrder(true), []),
    closeQuickOrder: useCallback(() => setShowQuickOrder(false), []),
    openTextGallery: useCallback(() => setShowTextGallery(true), []),
    closeTextGallery: useCallback(() => setShowTextGallery(false), []),
    openImageGallery: useCallback(() => setShowImageGallery(true), []),
    closeImageGallery: useCallback(() => setShowImageGallery(false), []),
    openForward: useCallback((message: UnifiedMessage) => {
      setForwardMessage(message);
      setShowForwardModal(true);
    }, []),
    closeForward: useCallback(() => {
      setShowForwardModal(false);
      setForwardMessage(null);
    }, []),
    closeAll,
  };
};

export default useUnifiedInboxModals;
