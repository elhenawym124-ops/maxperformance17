export type ToastKind = 'success' | 'danger';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

type Listener = (item: ToastItem) => void;

const listeners = new Set<Listener>();
let seq = 0;

export function toast(text: string, kind: ToastKind = 'success'): void {
  const item: ToastItem = { id: ++seq, kind, text };
  listeners.forEach((listener) => listener(item));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
