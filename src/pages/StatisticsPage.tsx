import { useState } from "react";
import { useStatistics, useCategoryStatistics, useCategories } from "@/hooks/use-queries";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, getProfitColor, getTodayString } from "@/lib/utils";
import type { StatsPeriod } from "@/types";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { format, subMonths } from "date-fns";
import { cn } from "@/lib/utils";

export function StatisticsPage() {
  const [period, setPeriod] = useState<StatsPeriod>("balance");
  const { data: stats = [], isLoading } = useStatistics(period);

  return (
    <div className="space-y-6">
      <Tabs value={period} onValueChange={(v) => setPeriod(v as StatsPeriod)}>
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="balance">Общий баланс</TabsTrigger>
          <TabsTrigger value="week">По неделям</TabsTrigger>
          <TabsTrigger value="month">По месяцам</TabsTrigger>
          <TabsTrigger value="year">По годам</TabsTrigger>
          <TabsTrigger value="categories">По категориям</TabsTrigger>
        </TabsList>

        {(["balance", "week", "month", "year"] as StatsPeriod[]).map((p) => (
          <TabsContent key={p} value={p}>
            {isLoading ? (
              <p className="text-muted-foreground">Загрузка...</p>
            ) : stats.length === 0 ? (
              <p className="text-muted-foreground">Нет данных за выбранный период</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {stats.map((s, i) => (
                  <StatsCard key={`${s.label}-${i}`} {...s} />
                ))}
              </div>
            )}
          </TabsContent>
        ))}

        <TabsContent value="categories">
          <CategoryStatisticsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CategoryStatisticsTab() {
  const today = getTodayString();
  const defaultStart = format(subMonths(new Date(), 1), "yyyy-MM-dd");
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(today);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { data: categories = [] } = useCategories();
  const { data: stats = [], isLoading } = useCategoryStatistics(
    selectedIds,
    startDate,
    endDate
  );

  const incomeCats = categories.filter((c) => c.type === "income");
  const expenseCats = categories.filter((c) => c.type === "expense");

  const toggleCategory = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAll = (type: "income" | "expense") => {
    const ids = categories.filter((c) => c.type === type).map((c) => c.id);
    const allSelected = ids.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...ids])]);
    }
  };

  const incomeTotal = stats.filter((s) => s.type === "income").reduce((a, s) => a + s.total, 0);
  const expenseTotal = stats.filter((s) => s.type === "expense").reduce((a, s) => a + s.total, 0);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Период</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-2">
              <Label>С даты</Label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>По дату</Label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <CategorySelector
          title="Доходы"
          type="income"
          categories={incomeCats}
          selectedIds={selectedIds}
          onToggle={toggleCategory}
          onSelectAll={() => selectAll("income")}
        />
        <CategorySelector
          title="Расходы"
          type="expense"
          categories={expenseCats}
          selectedIds={selectedIds}
          onToggle={toggleCategory}
          onSelectAll={() => selectAll("expense")}
        />
      </div>

      {selectedIds.length === 0 ? (
        <p className="text-sm text-muted-foreground">Выберите одну или несколько категорий</p>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">Загрузка...</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">Доход: </span>
              <span className="text-profit font-medium">{formatCurrency(incomeTotal)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Расход: </span>
              <span className="text-loss font-medium">{formatCurrency(expenseTotal)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Итого: </span>
              <span className={`font-medium ${getProfitColor(incomeTotal - expenseTotal)}`}>
                {formatCurrency(incomeTotal - expenseTotal)}
              </span>
            </div>
          </div>

          {stats.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет записей за период по выбранным категориям</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stats.map((s) => (
                <Card key={s.category_id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm font-medium">{s.category_name}</CardTitle>
                      <Badge variant={s.type === "income" ? "profit" : "loss"} className="text-[10px]">
                        {s.type === "income" ? "Доход" : "Расход"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className={`text-xl font-bold tabular-nums ${s.type === "income" ? "text-profit" : "text-loss"}`}>
                      {formatCurrency(s.total)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {s.transaction_count} {s.transaction_count === 1 ? "запись" : "записей"}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CategorySelector({
  title, type, categories, selectedIds, onToggle, onSelectAll,
}: {
  title: string;
  type: "income" | "expense";
  categories: { id: string; name: string }[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
}) {
  const allSelected = categories.length > 0 && categories.every((c) => selectedIds.includes(c.id));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={onSelectAll}>
          {allSelected ? "Снять все" : "Выбрать все"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {categories.map((c) => {
          const selected = selectedIds.includes(c.id);
          return (
            <button
              key={c.id}
              onClick={() => onToggle(c.id)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-sm transition-colors",
                selected
                  ? type === "income"
                    ? "border-profit/50 bg-profit/10 text-profit"
                    : "border-loss/50 bg-loss/10 text-loss"
                  : "border-border hover:bg-accent/50"
              )}
            >
              {c.name}
            </button>
          );
        })}
      </CardContent>
    </Card>
  );
}

function StatsCard({
  label, income, expense, profit, growth_percent, start_date, end_date,
}: {
  label: string;
  income: number;
  expense: number;
  profit: number;
  growth_percent: number | null;
  start_date: string;
  end_date: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        {start_date && end_date && (
          <p className="text-xs text-muted-foreground/60">
            {start_date} — {end_date}
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <p className={`text-2xl font-bold tabular-nums ${getProfitColor(profit)}`}>
          {formatCurrency(profit)}
        </p>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Доход</p>
            <p className="text-profit font-medium">{formatCurrency(income)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Расход</p>
            <p className="text-loss font-medium">{formatCurrency(expense)}</p>
          </div>
        </div>
        {growth_percent !== null && (
          <div className="flex items-center gap-1 text-xs">
            {growth_percent > 0 ? (
              <TrendingUp className="h-3 w-3 text-profit" />
            ) : growth_percent < 0 ? (
              <TrendingDown className="h-3 w-3 text-loss" />
            ) : (
              <Minus className="h-3 w-3 text-neutral" />
            )}
            <span className={getProfitColor(growth_percent)}>
              {growth_percent > 0 ? "+" : ""}{growth_percent.toFixed(1)}% к пред. периоду
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
