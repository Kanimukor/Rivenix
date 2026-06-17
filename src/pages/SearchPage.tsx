import { useState } from "react";
import { useSearch } from "@/hooks/use-queries";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDate, getProfileStatusLabel } from "@/lib/utils";
import { Search, ArrowDownLeft, ArrowUpRight, User } from "lucide-react";
import { useUIStore } from "@/store";

export function SearchPage() {
  const [query, setQuery] = useState("");
  const { data: results = [], isLoading } = useSearch(query);
  const { setSelectedDate, setDayPanelOpen, setPage } = useUIStore();

  const handleClick = (date: string) => {
    setSelectedDate(date);
    setDayPanelOpen(true);
    setPage("calendar");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-10"
          placeholder="Поиск по комментарию, категории или сумме..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      {query.length < 2 ? (
        <p className="text-center text-sm text-muted-foreground">
          Введите минимум 2 символа для поиска
        </p>
      ) : isLoading ? (
        <p className="text-center text-sm text-muted-foreground">Поиск...</p>
      ) : results.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">Ничего не найдено</p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Найдено: {results.length}</p>
          {results.map((tx) => (
            <button
              key={tx.id}
              onClick={() => handleClick(tx.date)}
              className="flex w-full items-center gap-3 rounded-lg border border-border/50 p-3 text-left transition-colors hover:bg-accent/30"
            >
              <div className={`rounded-full p-1.5 ${tx.type === "income" ? "bg-profit/10" : "bg-loss/10"}`}>
                {tx.type === "income"
                  ? <ArrowUpRight className="h-3.5 w-3.5 text-profit" />
                  : <ArrowDownLeft className="h-3.5 w-3.5 text-loss" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`font-semibold ${tx.type === "income" ? "text-profit" : "text-loss"}`}>
                    {tx.type === "income" ? "+" : "-"}{formatCurrency(tx.amount)}
                  </span>
                  <Badge variant="secondary" className="text-[10px]">{tx.category_name}</Badge>
                </div>
                {tx.comment && (
                  <p className="text-xs text-muted-foreground truncate">{tx.comment}</p>
                )}
                {tx.profile_name && (
                  <p className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                    <User className="h-3 w-3" />
                    {tx.profile_name}
                    {tx.profile_status && ` · ${getProfileStatusLabel(tx.profile_status)}`}
                  </p>
                )}
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>{formatDate(tx.date)}</p>
                <p>{tx.time}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
