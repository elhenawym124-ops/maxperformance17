import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EmojiClickData, EmojiStyle, Theme } from 'emoji-picker-react';

const EmojiPicker = lazy(() => import('emoji-picker-react'));

interface EmojiPopoverProps {
  onSelect: (emoji: string) => void;
}

const readDarkMode = (): boolean =>
  typeof document !== 'undefined' &&
  document.documentElement.classList.contains('dark');

/** Native glyphs: instant paint, no external emoji CDN (offline-safe). */
const NATIVE_STYLE = 'native' as EmojiStyle;

export const EmojiPopover: React.FC<EmojiPopoverProps> = ({ onSelect }) => {
  const { t } = useTranslation();
  const [isDark, setIsDark] = useState<boolean>(readDarkMode);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const observer = new MutationObserver(() => setIsDark(readDarkMode()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  const theme: Theme = isDark ? ('dark' as Theme) : ('light' as Theme);

  return (
    <div
      className="mp-popover mp-emoji-pop"
      role="dialog"
      aria-label={String(t('unifiedInbox.emoji'))}
    >
      <Suspense
        fallback={
          <div
            className="mp-emoji-pop__loading"
            role="status"
            aria-label={String(t('unifiedInbox.loading'))}
          >
            <span className="mp-composer__spinner" aria-hidden="true" />
          </div>
        }
      >
        <EmojiPicker
          theme={theme}
          emojiStyle={NATIVE_STYLE}
          width="100%"
          height={360}
          previewConfig={{ showPreview: false }}
          searchPlaceholder={String(t('common.search'))}
          searchClearButtonLabel={String(t('common.clear'))}
          onEmojiClick={(emojiData: EmojiClickData) =>
            onSelect(emojiData.emoji)
          }
        />
      </Suspense>
    </div>
  );
};

export default EmojiPopover;
