import React from 'react';
import { type InboxModalState } from '../hooks/useUnifiedInboxModals';
import UnifiedInboxModals from './UnifiedInboxModals';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../types/unifiedInboxTypes';
import { InboxShortcutsSheet } from './common/InboxShortcutsSheet';

interface ForwardTarget {
  filename: string;
  url: string;
}

interface UnifiedInboxModalsHostProps {
  modals: InboxModalState;
  selectedConversation: UnifiedConversation | null;
  conversations: UnifiedConversation[];
  onAppendText: (text: string) => void;
  onAddImages: (images: ForwardTarget[]) => void;
  onForward: (targetConversationId: string) => void;
  showShortcuts: boolean;
  onCloseShortcuts: () => void;
}

/**
 * Lazy-free modal host kept outside the page shell so the shell stays a thin
 * composition root (<300 LOC). Behaviour is identical to Wave-0.
 */
export const UnifiedInboxModalsHost: React.FC<UnifiedInboxModalsHostProps> = ({
  modals,
  selectedConversation,
  conversations,
  onAppendText,
  onAddImages,
  onForward,
  showShortcuts,
  onCloseShortcuts,
}) => {
  return (
    <>
      <UnifiedInboxModals
        showQuickOrder={modals.showQuickOrder}
        setShowQuickOrder={modals.closeQuickOrder}
        selectedConversation={selectedConversation}
        showTextGallery={modals.showTextGallery}
        setShowTextGallery={modals.closeTextGallery}
        onTextGallerySelect={(text: { content: string }) => {
          onAppendText(text.content);
          modals.closeTextGallery();
        }}
        onLoadQuickReplies={() => undefined}
        showImageGallery={modals.showImageGallery}
        setShowImageGallery={modals.closeImageGallery}
        onImageGallerySelect={(url: string, filename: string) => {
          onAddImages([{ url, filename }]);
          modals.closeImageGallery();
        }}
        onMultipleImagesSelect={(images: ForwardTarget[]) => {
          onAddImages(images);
          modals.closeImageGallery();
        }}
        showForwardModal={modals.showForwardModal}
        setShowForwardModal={modals.closeForward}
        setForwardMessage={modals.closeForward}
        onForwardMessage={onForward}
        conversations={conversations}
      />
      {showShortcuts ? <InboxShortcutsSheet onClose={onCloseShortcuts} /> : null}
    </>
  );
};

export default UnifiedInboxModalsHost;

export type { UnifiedMessage };
