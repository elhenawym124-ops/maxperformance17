import { useEffect, useRef } from 'react';

export interface InboxShortcutHandlers {
  onSearch: () => void;
  onSend: () => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  onHelp: () => void;
}

const isTypingTarget = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    el.isContentEditable === true
  );
};

/**
 * Facebook-inbox-style keyboard shortcuts for the unified inbox page.
 * `/` search, `j`/`k` next/prev conversation, Ctrl/Cmd+Enter send,
 * `?` shortcuts sheet, `Escape` closes menus/panels.
 */
export const useInboxShortcuts = (handlers: InboxShortcutHandlers): void => {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing = isTypingTarget(event.target);
      const h = handlersRef.current;

      if (event.key === 'Escape') {
        h.onClose();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        h.onSend();
        return;
      }

      if (typing) return;

      if (event.key === '/') {
        event.preventDefault();
        h.onSearch();
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        h.onHelp();
        return;
      }
      if (event.key === 'j') {
        event.preventDefault();
        h.onNext();
        return;
      }
      if (event.key === 'k') {
        event.preventDefault();
        h.onPrev();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
};

export default useInboxShortcuts;
