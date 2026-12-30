import { useEffect } from "react";

interface UsePosShortcutsOptions {
  searchRef: React.RefObject<HTMLInputElement | null>;
  cartLength: number;
  blocked?: boolean;
  onOpenPayment: () => void;
  onCloseModals: () => void;
}

export function usePosShortcuts({
  searchRef,
  cartLength,
  blocked = false,
  onOpenPayment,
  onCloseModals,
}: UsePosShortcutsOptions) {
  useEffect(() => {
    const shortcuts = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "F4" && cartLength > 0 && !blocked) {
        e.preventDefault();
        onOpenPayment();
      }
      if (e.key === "Escape") {
        onCloseModals();
      }
    };
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  }, [cartLength, blocked, onOpenPayment, onCloseModals, searchRef]);
}
