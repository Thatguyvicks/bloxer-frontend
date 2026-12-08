import { create } from 'zustand';

export type ToastKind = 'success' | 'error' | 'info';
export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface ToastState {
  toasts: Toast[];
  push: (kind: ToastKind, title: string, message?: string) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (kind, title, message) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-3), { id, kind, title, message }] }));
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, kind === 'error' ? 6500 : 4200);
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  success: (title: string, message?: string) => useToastStore.getState().push('success', title, message),
  error: (title: string, message?: string) => useToastStore.getState().push('error', title, message),
  info: (title: string, message?: string) => useToastStore.getState().push('info', title, message),
};

interface UiState {
  sidebarOpen: boolean;
  notificationCount: number;
  setSidebar: (open: boolean) => void;
  setNotificationCount: (count: number) => void;
  decrementNotifications: (count?: number) => void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  notificationCount: 0,
  setSidebar: (sidebarOpen) => set({ sidebarOpen }),
  setNotificationCount: (notificationCount) => set({ notificationCount }),
  decrementNotifications: (count = 1) =>
    set((state) => ({ notificationCount: Math.max(0, state.notificationCount - count) })),
}));
