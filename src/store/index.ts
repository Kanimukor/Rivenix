import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppPage, ViewMode } from "@/types";

interface AuthState {
  user: { userId: string; username: string; phone?: string } | null;
  isAuthenticated: boolean;
  setUser: (user: { userId: string; username: string; phone?: string } | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  isAuthenticated: false,
  setUser: (user) => set({ user, isAuthenticated: !!user }),
  logout: () => set({ user: null, isAuthenticated: false }),
}));

interface ThemeState {
  theme: "dark" | "light";
  toggleTheme: () => void;
  setTheme: (theme: "dark" | "light") => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: "dark",
      toggleTheme: () =>
        set({ theme: get().theme === "dark" ? "light" : "dark" }),
      setTheme: (theme) => set({ theme }),
    }),
    { name: "rivenix-theme" }
  )
);

interface UIState {
  currentPage: AppPage;
  setPage: (page: AppPage) => void;
  calendarView: ViewMode;
  setCalendarView: (view: ViewMode) => void;
  selectedDate: string | null;
  setSelectedDate: (date: string | null) => void;
  isDayPanelOpen: boolean;
  setDayPanelOpen: (open: boolean) => void;
  isNewTransactionOpen: boolean;
  setNewTransactionOpen: (open: boolean) => void;
}

export const useUIStore = create<UIState>()((set) => ({
  currentPage: "calendar",
  setPage: (page) => set({ currentPage: page }),
  calendarView: "month",
  setCalendarView: (view) => set({ calendarView: view }),
  selectedDate: null,
  setSelectedDate: (date) => set({ selectedDate: date }),
  isDayPanelOpen: false,
  setDayPanelOpen: (open) => set({ isDayPanelOpen: open }),
  isNewTransactionOpen: false,
  setNewTransactionOpen: (open) => set({ isNewTransactionOpen: open }),
}));
