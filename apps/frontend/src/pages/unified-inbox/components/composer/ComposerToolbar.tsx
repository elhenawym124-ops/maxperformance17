import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BoltIcon,
  DocumentTextIcon,
  FaceSmileIcon,
  PaperClipIcon,
  PhotoIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';

export type ComposerMenu = 'attach' | 'emoji' | null;

interface ComposerToolbarProps {
  openMenu: ComposerMenu;
  onToggleMenu: (menu: Exclude<ComposerMenu, null>) => void;
  onSelectFile: (file: File) => void;
  onOpenTextGallery: () => void;
  onOpenImageGallery: () => void;
  onToggleQuickReplies: () => void;
  showQuickReplies: boolean;
  quickRepliesCount: number;
  uploadingFile: boolean;
  onGenerateAiReply: () => void;
  generatingAiReply: boolean;
}

const IMAGE_ACCEPT = 'image/*';
const FILE_ACCEPT =
  'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.rar';

export const ComposerToolbar: React.FC<ComposerToolbarProps> = ({
  openMenu,
  onToggleMenu,
  onSelectFile,
  onOpenTextGallery,
  onOpenImageGallery,
  onToggleQuickReplies,
  showQuickReplies,
  quickRepliesCount,
  uploadingFile,
  onGenerateAiReply,
  generatingAiReply,
}) => {
  const { t } = useTranslation();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onSelectFile(file);
    event.target.value = '';
  };

  const pickImage = () => {
    onToggleMenu('attach');
    imageInputRef.current?.click();
  };

  const pickFile = () => {
    onToggleMenu('attach');
    fileInputRef.current?.click();
  };

  return (
    <>
      <div className="mp-composer__tools">
        <input
          ref={imageInputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          className="mp-composer__file-input"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileChange}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept={FILE_ACCEPT}
          className="mp-composer__file-input"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileChange}
        />

        <button
          type="button"
          className="mp-icon-btn mp-composer__tool"
          aria-label={String(t('unifiedInbox.attachFile'))}
          aria-expanded={openMenu === 'attach'}
          aria-haspopup="menu"
          disabled={uploadingFile}
          onClick={() => onToggleMenu('attach')}
        >
          {uploadingFile ? (
            <span
              className="mp-composer__spinner mp-composer__spinner--sm"
              aria-hidden="true"
            />
          ) : (
            <PaperClipIcon className="mp-composer__icon" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-composer__tool"
          aria-label={String(t('unifiedInbox.emoji'))}
          aria-expanded={openMenu === 'emoji'}
          aria-haspopup="dialog"
          data-active={openMenu === 'emoji'}
          onClick={() => onToggleMenu('emoji')}
        >
          <FaceSmileIcon className="mp-composer__icon" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-composer__tool"
          aria-label={String(t('unifiedInbox.aiDraft'))}
          title={String(t('unifiedInbox.aiDraft'))}
          disabled={generatingAiReply}
          onClick={onGenerateAiReply}
        >
          {generatingAiReply ? (
            <span
              className="mp-composer__spinner mp-composer__spinner--sm"
              aria-hidden="true"
            />
          ) : (
            <SparklesIcon className="mp-composer__icon" aria-hidden="true" />
          )}
        </button>

        <div className="mp-composer__tool-wrap">
          <button
            type="button"
            className="mp-icon-btn mp-composer__tool"
            aria-label={String(t('unifiedInbox.quickReplies'))}
            aria-expanded={showQuickReplies}
            aria-haspopup="dialog"
            data-active={showQuickReplies}
            onClick={onToggleQuickReplies}
          >
            <BoltIcon className="mp-composer__icon" aria-hidden="true" />
          </button>
          {quickRepliesCount > 0 ? (
            <span className="mp-badge mp-composer__badge" aria-hidden="true">
              {quickRepliesCount > 99 ? '99+' : quickRepliesCount}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          className="mp-icon-btn mp-composer__tool"
          aria-label={String(t('unifiedInbox.savedTexts'))}
          onClick={onOpenTextGallery}
        >
          <DocumentTextIcon className="mp-composer__icon" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-composer__tool"
          aria-label={String(t('unifiedInbox.savedImages'))}
          onClick={onOpenImageGallery}
        >
          <PhotoIcon className="mp-composer__icon" aria-hidden="true" />
        </button>
      </div>

      {openMenu === 'attach' ? (
        <div className="mp-popover mp-composer__menu" role="menu">
          <button
            type="button"
            role="menuitem"
            className="mp-menu-item"
            onClick={pickImage}
          >
            <PhotoIcon className="mp-composer__icon-sm" aria-hidden="true" />
            <span>{t('unifiedInbox.image')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="mp-menu-item"
            onClick={pickFile}
          >
            <PaperClipIcon
              className="mp-composer__icon-sm"
              aria-hidden="true"
            />
            <span>{t('unifiedInbox.attachFile')}</span>
          </button>
        </div>
      ) : null}
    </>
  );
};

export default ComposerToolbar;
