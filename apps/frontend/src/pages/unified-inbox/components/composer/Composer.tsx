import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpIcon, XMarkIcon } from '@heroicons/react/24/outline';

import '@/styles/unified-inbox-composer.css';

import { AttachmentStrip } from './AttachmentStrip';
import { ComposerToolbar } from './ComposerToolbar';
import type { ComposerMenu } from './ComposerToolbar';
import { EmojiPopover } from './EmojiPopover';
import { QuickReplyPanel } from './QuickReplyPanel';
import { ReplyPreview } from './ReplyPreview';

import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../../types/unifiedInboxTypes';
import type { useAiReplyAssist } from '@/components/ai-reply/useAiReplyAssist';

export type AiReplyAssistState = ReturnType<typeof useAiReplyAssist>;

export interface ComposerProps {
  conversation: UnifiedConversation;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  uploadingFile: boolean;
  attachments: Array<{ url: string; name: string; type: string }>;
  onRemoveAttachment: (index: number) => void;
  onSelectFile: (file: File) => void;
  replyToMsg: UnifiedMessage | null;
  onCancelReply: () => void;
  quickReplies: any[];
  showQuickReplies: boolean;
  onToggleQuickReplies: () => void;
  onSelectQuickReply: (q: any) => void;
  onOpenTextGallery: () => void;
  onOpenImageGallery: () => void;
  aiReply: AiReplyAssistState;
  error: string | null;
  onDismissError: () => void;
}

const MAX_ROWS = 5;

const PLATFORM_I18N = {
  facebook: 'unifiedInbox.platforms.facebook',
  instagram: 'unifiedInbox.platforms.instagram',
  whatsapp: 'unifiedInbox.platforms.whatsapp',
  telegram: 'unifiedInbox.platforms.telegram',
} as const;

const isDesktopKeyboard = (): boolean => {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return window.innerWidth > 900 && !coarsePointer;
};

export const Composer: React.FC<ComposerProps> = ({
  conversation,
  value,
  onChange,
  onSend,
  sending,
  uploadingFile,
  attachments,
  onRemoveAttachment,
  onSelectFile,
  replyToMsg,
  onCancelReply,
  quickReplies,
  showQuickReplies,
  onToggleQuickReplies,
  onSelectQuickReply,
  onOpenTextGallery,
  onOpenImageGallery,
  aiReply,
  error,
  onDismissError,
}) => {
  const { t } = useTranslation();
  const [openMenu, setOpenMenu] = useState<ComposerMenu>(null);
  const [quickReplyClosed, setQuickReplyClosed] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const quickRepliesOpen = showQuickReplies && !quickReplyClosed;
  const hasPopover = openMenu !== null || quickRepliesOpen;
  const canSend = value.trim().length > 0 || attachments.length > 0;
  const sendDisabled = !canSend || sending;

  useEffect(() => {
    if (!showQuickReplies) setQuickReplyClosed(false);
  }, [showQuickReplies]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input || typeof window === 'undefined') return;
    input.style.height = 'auto';
    const styles = window.getComputedStyle(input);
    const lineHeight = parseFloat(styles.lineHeight) || 21;
    const padding =
      (parseFloat(styles.paddingTop) || 0) +
      (parseFloat(styles.paddingBottom) || 0);
    const maxHeight = lineHeight * MAX_ROWS + padding;
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value]);

  useEffect(() => {
    if (!hasPopover) return undefined;
    const closePopovers = () => {
      setOpenMenu(null);
      if (showQuickReplies) onToggleQuickReplies();
    };
    const handleMouseDown = (event: MouseEvent) => {
      if (fieldRef.current?.contains(event.target as Node)) return;
      closePopovers();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePopovers();
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [hasPopover, showQuickReplies, onToggleQuickReplies]);

  const focusInput = useCallback(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const submit = useCallback(() => {
    if (sendDisabled) return;
    setOpenMenu(null);
    setQuickReplyClosed(false);
    onSend();
    focusInput();
  }, [focusInput, onSend, sendDisabled]);

  const handleInputKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key !== 'Enter') return;
    const sendShortcut =
      event.ctrlKey ||
      event.metaKey ||
      (!event.shiftKey && isDesktopKeyboard());
    if (!sendShortcut) return;
    // Own the shortcut while composing: the shell also listens for
    // Ctrl/Cmd+Enter on window (duplicate send if it bubbles through).
    event.preventDefault();
    event.stopPropagation();
    submit();
  };

  const handleToggleMenu = (menu: Exclude<ComposerMenu, null>) => {
    setOpenMenu((previous) => (previous === menu ? null : menu));
  };

  const handleToggleQuickReplies = () => {
    setOpenMenu(null);
    setQuickReplyClosed(false);
    onToggleQuickReplies();
  };

  const handleSelectFile = (file: File) => {
    setOpenMenu(null);
    onSelectFile(file);
  };

  const handleSelectEmoji = (emoji: string) => {
    onChange(`${value}${emoji}`);
  };

  const handleSelectQuickReply = (reply: any) => {
    setQuickReplyClosed(true);
    onSelectQuickReply(reply);
    focusInput();
  };

  const platform = String(t(PLATFORM_I18N[conversation.platform]));
  const placeholder = String(t('unifiedInbox.inputPlaceholder', { platform }));
  const replySender = replyToMsg?.isFromCustomer
    ? conversation.contactName
    : String(t('unifiedInbox.youPrefix')).replace(/[\s:]+$/, '');

  return (
    <div className="mp-composer">
      {error ? (
        <div className="mp-composer__error" role="alert">
          <span className="mp-composer__error-text">{error}</span>
          <button
            type="button"
            className="mp-icon-btn"
            aria-label={String(t('unifiedInbox.dismiss'))}
            onClick={onDismissError}
          >
            <XMarkIcon className="mp-composer__icon-sm" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {replyToMsg ? (
        <ReplyPreview
          message={replyToMsg}
          senderName={replySender}
          onCancel={onCancelReply}
        />
      ) : null}

      {attachments.length > 0 || uploadingFile ? (
        <AttachmentStrip
          attachments={attachments}
          uploading={uploadingFile}
          onRemove={onRemoveAttachment}
        />
      ) : null}

      <div className="mp-composer__field" ref={fieldRef}>
        {openMenu === 'emoji' ? (
          <EmojiPopover onSelect={handleSelectEmoji} />
        ) : null}

        {quickRepliesOpen ? (
          <QuickReplyPanel
            items={quickReplies}
            onSelect={handleSelectQuickReply}
          />
        ) : null}

        <textarea
          ref={inputRef}
          className="mp-composer__input"
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleInputKeyDown}
        />

        <div className="mp-composer__bar">
          <ComposerToolbar
            openMenu={openMenu}
            onToggleMenu={handleToggleMenu}
            onSelectFile={handleSelectFile}
            onOpenTextGallery={onOpenTextGallery}
            onOpenImageGallery={onOpenImageGallery}
            onToggleQuickReplies={handleToggleQuickReplies}
            showQuickReplies={quickRepliesOpen}
            quickRepliesCount={quickReplies.length}
            uploadingFile={uploadingFile}
            aiReply={aiReply}
          />
          <button
            type="button"
            className="mp-composer__send"
            disabled={sendDisabled}
            aria-label={String(t('unifiedInbox.send'))}
            onClick={submit}
          >
            {sending ? (
              <span className="mp-composer__spinner" aria-hidden="true" />
            ) : (
              <ArrowUpIcon className="mp-composer__icon" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Composer;
