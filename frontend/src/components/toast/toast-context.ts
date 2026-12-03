import { createContext, useContext } from 'react';

// Toasts = instant feedback for YOUR OWN actions ("Listing published"). Things done to you by
// others are stored notifications (the bell), not toasts. Design §8, "two channels".
export type ToastType = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  type: ToastType;
  message: string; // already translated
}

export interface ToastApi {
  show: (type: ToastType, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>');
  return api;
}
