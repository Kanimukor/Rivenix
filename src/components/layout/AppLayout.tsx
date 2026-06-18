import { useAuthStore, useThemeStore, useUIStore } from "@/store";
import { useBalance } from "@/hooks/use-queries";
import { api } from "@/db/api";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency, getProfitColor } from "@/lib/utils";
import {
  Calendar,
  BarChart3,
  LineChart,
  Search,
  Settings,
  Users,
  LogOut,
  Plus,
  Moon,
  Sun,
  TrendingUp,
  MoreHorizontal,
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

const MOBILE_NAV: AppPage[] = ["calendar", "statistics", "analytics", "search"];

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

  const currentLabel = NAV_ITEMS.find((n) => n.page === currentPage)?.label;

  return (
    <div className="flex h-[100dvh] overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-56 flex-col border-r border-border bg-card/50 shrink-0">
        <SidebarBrand />
        <SidebarNav currentPage={currentPage} setPage={setPage} showShortcuts />
        <SidebarFooter
          user={user?.username}
          theme={theme}
          onNewTransaction={() => setNewTransactionOpen(true)}
          onToggleTheme={toggleTheme}
          onLogout={handleLogout}
        />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2 lg:block">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10">
                <TrendingUp className="h-3.5 w-3.5 text-primary" />
              </div>
            </div>
            <h1 className="truncate text-base font-semibold sm:text-lg">{currentLabel}</h1>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[10px] text-muted-foreground sm:text-xs">Баланс</p>
            <p className={`text-base font-bold tabular-nums sm:text-xl ${getProfitColor(balance)}`}>
              {formatCurrency(balance)}
            </p>
          </div>
        </header>

        <div className="flex-1 overflow-auto p-4 pb-24 sm:p-6 lg:pb-6">{children}</div>
      </main>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 lg:hidden pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-stretch justify-around px-1 pt-1">
          {MOBILE_NAV.map((page) => {
            const item = NAV_ITEMS.find((n) => n.page === page)!;
            const active = currentPage === page;
            return (
              <button
                key={page}
                onClick={() => setPage(page)}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10px] transition-colors ${
                  active
                    ? "text-primary font-medium"
                    : "text-muted-foreground"
                }`}
              >
                <span className={active ? "text-primary" : ""}>{item.icon}</span>
                <span className="truncate w-full text-center">{item.label}</span>
              </button>
            );
          })}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10px] transition-colors ${
                  ["profiles", "settings"].includes(currentPage)
                    ? "text-primary font-medium"
                    : "text-muted-foreground"
                }`}
              >
                <MoreHorizontal className="h-4 w-4" />
                <span>Ещё</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top" className="mb-2 w-52">
              <DropdownMenuItem onClick={() => setPage("profiles")} className="gap-2">
                <Users className="h-4 w-4" /> Профили
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPage("settings")} className="gap-2">
                <Settings className="h-4 w-4" /> Настройки
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setNewTransactionOpen(true)} className="gap-2">
                <Plus className="h-4 w-4" /> Новая запись
              </DropdownMenuItem>
              <DropdownMenuItem onClick={toggleTheme} className="gap-2">
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {theme === "dark" ? "Светлая тема" : "Тёмная тема"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout} className="gap-2 text-destructive focus:text-destructive">
                <LogOut className="h-4 w-4" /> Выйти ({user?.username})
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </nav>

      {/* Mobile FAB */}
      <Button
        size="icon"
        className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 h-12 w-12 rounded-full shadow-lg lg:hidden"
        onClick={() => setNewTransactionOpen(true)}
        aria-label="Новая запись"
      >
        <Plus className="h-5 w-5" />
      </Button>
    </div>
  );
}

function SidebarBrand() {
  return (
    <div className="flex items-center gap-2 px-4 py-5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
        <TrendingUp className="h-4 w-4 text-primary" />
      </div>
      <span className="font-semibold tracking-tight">Rivenix</span>
    </div>
  );
}

function SidebarNav({
  currentPage,
  setPage,
  showShortcuts,
}: {
  currentPage: AppPage;
  setPage: (page: AppPage) => void;
  showShortcuts?: boolean;
}) {
  return (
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
          {showShortcuts && item.shortcut && (
            <span className="ml-auto text-xs text-muted-foreground/60">⌘{item.shortcut}</span>
          )}
        </button>
      ))}
    </nav>
  );
}

function SidebarFooter({
  user,
  theme,
  onNewTransaction,
  onToggleTheme,
  onLogout,
}: {
  user?: string;
  theme: "dark" | "light";
  onNewTransaction: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="p-3 space-y-2">
      <Button
        variant="outline"
        size="sm"
        className="w-full justify-start gap-2"
        onClick={onNewTransaction}
      >
        <Plus className="h-4 w-4" />
        Новая запись
        <span className="ml-auto text-xs text-muted-foreground">⌘N</span>
      </Button>
      <Separator />
      <div className="flex items-center justify-between px-1">
        <span className="text-xs text-muted-foreground truncate">{user}</span>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onToggleTheme}>
            {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onLogout}>
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
