import { useAuthStore, useThemeStore, useUIStore } from "@/store";
import { useBalance } from "@/hooks/use-queries";
import { api } from "@/db/api";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatCurrency, getProfitColor } from "@/lib/utils";
import {
  Calendar, BarChart3, LineChart, Search, Settings, Users,
  LogOut, Plus, Moon, Sun, TrendingUp,
} from "lucide-react";
import type { AppPage } from "@/types";
import { useHotkeys } from "react-hotkeys-hook";

const NAV_ITEMS: { page: AppPage; label: string; icon: React.ReactNode; shortcut?: string }[] = [
  { page: "calendar", label: "Календарь", icon: <Calendar className="h-4 w-4" />, shortcut: "1" },
  { page: "statistics", label: "Статистика", icon: <BarChart3 className="h-4 w-4" />, shortcut: "2" },
  { page: "analytics", label: "Аналитика", icon: <LineChart className="h-4 w-4" />, shortcut: "3" },
  { page: "search", label: "Поиск", icon: <Search className="h-4 w-4" />, shortcut: "4" },
  { page: "profiles", label: "Профили", icon: <Users className="h-4 w-4" />, shortcut: "5" },
  { page: "settings", label: "Настройки", icon: <Settings className="h-4 w-4" />, shortcut: "6" },
];

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { currentPage, setPage, setNewTransactionOpen } = useUIStore();
  const { user, logout: storeLogout } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const { data: balance = 0 } = useBalance();
  const queryClient = useQueryClient();

  useHotkeys("mod+n", (e) => {
    e.preventDefault();
    setNewTransactionOpen(true);
  });

  useHotkeys("mod+1", () => setPage("calendar"));
  useHotkeys("mod+2", () => setPage("statistics"));
  useHotkeys("mod+3", () => setPage("analytics"));
  useHotkeys("mod+4", () => setPage("search"));
  useHotkeys("mod+5", () => setPage("profiles"));
  useHotkeys("mod+6", () => setPage("settings"));

  const handleLogout = async () => {
    await api.logout();
    storeLogout();
    queryClient.clear();
  };

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="flex w-56 flex-col border-r border-border bg-card/50">
        <div className="flex items-center gap-2 px-4 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <TrendingUp className="h-4 w-4 text-primary" />
          </div>
          <span className="font-semibold tracking-tight">Rivenix</span>
        </div>

        <nav className="flex-1 space-y-1 px-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.page}
              onClick={() => setPage(item.page)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                currentPage === item.page
                  ? "bg-accent text-accent-foreground font-medium"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              }`}
            >
              {item.icon}
              {item.label}
              {item.shortcut && (
                <span className="ml-auto text-xs text-muted-foreground/60">⌘{item.shortcut}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="p-3 space-y-2">
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start gap-2"
            onClick={() => setNewTransactionOpen(true)}
          >
            <Plus className="h-4 w-4" />
            Новая запись
            <span className="ml-auto text-xs text-muted-foreground">⌘N</span>
          </Button>
          <Separator />
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-muted-foreground truncate">{user?.username}</span>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={toggleTheme}>
                {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleLogout}>
                <LogOut className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h1 className="text-lg font-semibold">
              {NAV_ITEMS.find((n) => n.page === currentPage)?.label}
            </h1>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Общий баланс</p>
            <p className={`text-xl font-bold tabular-nums ${getProfitColor(balance)}`}>
              {formatCurrency(balance)}
            </p>
          </div>
        </header>
        <div className="flex-1 overflow-auto p-6">{children}</div>
      </main>
    </div>
  );
}
