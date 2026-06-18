import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore, useThemeStore, useUIStore } from "@/store";
import { api } from "@/db/api";
import { LoginPage } from "@/pages/LoginPage";
import { AdminLoginPage } from "@/pages/AdminLoginPage";
import { AppLayout } from "@/components/layout/AppLayout";
import { CalendarView } from "@/components/calendar/CalendarView";
import { DayPanel, NewTransactionDialog } from "@/components/transactions/TransactionPanel";
import { StatisticsPage } from "@/pages/StatisticsPage";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { SearchPage } from "@/pages/SearchPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { ProfilesPage } from "@/pages/ProfilesPage";
import { Loader2 } from "lucide-react";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

function isAdminAuthPath(): boolean {
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  return path === "/authadmin";
}

function AdminAppContent() {
  const { isAuthenticated, setUser } = useAuthStore();
  const { theme } = useThemeStore();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    api.checkSession()
      .then((session) => {
        if (session) {
          setUser({
            userId: session.user_id,
            username: session.username,
            phone: session.phone ?? undefined,
          });
          window.location.href = "/";
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [setUser]);

  if (checking) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isAuthenticated) {
    window.location.href = "/";
    return null;
  }

  return <AdminLoginPage />;
}

function AppContent() {
  const { isAuthenticated, setUser } = useAuthStore();
  const { theme } = useThemeStore();
  const { currentPage } = useUIStore();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    api.checkSession()
      .then((session) => {
        if (session) {
          setUser({
            userId: session.user_id,
            username: session.username,
            phone: session.phone ?? undefined,
          });
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [setUser]);

  if (checking) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return (
    <>
      <AppLayout>
        {currentPage === "calendar" && <CalendarView />}
        {currentPage === "statistics" && <StatisticsPage />}
        {currentPage === "analytics" && <AnalyticsPage />}
        {currentPage === "search" && <SearchPage />}
        {currentPage === "profiles" && <ProfilesPage />}
        {currentPage === "settings" && <SettingsPage />}
      </AppLayout>
      <DayPanel />
      <NewTransactionDialog />
    </>
  );
}

export default function App() {
  const adminRoute = isAdminAuthPath();

  return (
    <QueryClientProvider client={queryClient}>
      {adminRoute ? <AdminAppContent /> : <AppContent />}
    </QueryClientProvider>
  );
}
