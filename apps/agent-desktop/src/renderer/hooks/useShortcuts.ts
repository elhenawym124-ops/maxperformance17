import { useEffect, useRef } from 'react';

/**
 * Ctrl + a key, by its place on the keyboard: with an Arabic layout the letter itself is another one.
 */
export function useShortcuts(actions: Record<string, () => void>): void {
  const ref = useRef(actions);
  ref.current = actions;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = ref.current[event.code];
      if (!action || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      action();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
