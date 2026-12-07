import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { XMarkIcon } from '@heroicons/react/24/outline';

export interface ThreadLightboxProps {
  url: string;
  onClose: () => void;
}

export const ThreadLightbox: React.FC<ThreadLightboxProps> = ({
  url,
  onClose,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="mp-thread-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={String(t('unifiedInbox.image'))}
      onClick={onClose}
    >
      <button
        type="button"
        className="mp-thread-lightbox__close"
        aria-label={String(t('unifiedInbox.close'))}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <XMarkIcon aria-hidden="true" />
      </button>
      <img
        src={url}
        alt=""
        className="mp-thread-lightbox__img"
        onClick={(event) => event.stopPropagation()}
      />
    </div>
  );
};

export default ThreadLightbox;
