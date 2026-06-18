import { useState, useMemo } from "react";
import {
  useTransactionsRange, useCategoryBreakdown,
} from "@/hooks/use-queries";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency, getTodayString } from "@/lib/utils";
import { exportToCSV, exportToPDF } from "@/utils/export";
import type { ChartView } from "@/types";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { Download, FileText } from "lucide-react";
import { format, subMonths, parseISO } from "date-fns";

const PIE_COLORS = [
  "#22c55e", "#3b82f6", "#f59e0b", "#ef4444", "#8b5cf6",
  "#06b6d4", "#ec4899", "#84cc16", "#f97316",
];

export function AnalyticsPage() {
  const today = getTodayString();
  const defaultStart = format(subMonths(new Date(), 1), "yyyy-MM-dd");
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(today);
  const [chartView, setChartView] = useState<ChartView>("balance");

  const { data: transactions = [] } = useTransactionsRange(startDate, endDate);
  const { data: expenseBreakdown = [] } = useCategoryBreakdown(startDate, endDate, "expense");

  const balanceData = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    const byDate = new Map<string, { date: string; income: number; expense: number }>();

    sorted.forEach((t) => {
      const entry = byDate.get(t.date) ?? { date: t.date, income: 0, expense: 0 };
      if (t.type === "income") entry.income += t.amount;
      else entry.expense += t.amount;
      byDate.set(t.date, entry);
    });

    return Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => {
        running += d.income - d.expense;
        return {
          date: format(parseISO(d.date), "dd.MM"),
          balance: running,
          income: d.income,
          expense: d.expense,
        };
      });
  }, [transactions]);

  const pieData = expenseBreakdown.map((c) => ({
    name: c.category_name,
    value: c.amount,
    percentage: c.percentage,
  }));

  const handleExportCSV = () => {
    exportToCSV(transactions, `rivenix_${startDate}_${endDate}.csv`);
  };

  const handleExportPDF = async () => {
    await exportToPDF(transactions, "Отчёт по транзакциям", startDate, endDate);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Период анализа</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-2 flex-1 min-w-[140px]">
              <Label>С даты</Label>
              <Input type="date" className="w-full" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="space-y-2 flex-1 min-w-[140px]">
              <Label>По дату</Label>
              <Input type="date" className="w-full" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <Button variant="outline" size="sm" onClick={handleExportCSV} className="gap-2">
                <Download className="h-4 w-4" /> CSV
              </Button>
              <Button variant="outline" size="sm" onClick={handleExportPDF} className="gap-2">
                <FileText className="h-4 w-4" /> PDF
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs value={chartView} onValueChange={(v) => setChartView(v as ChartView)}>
        <TabsList className="flex h-auto w-full flex-wrap gap-1">
          <TabsTrigger value="balance">Баланс</TabsTrigger>
          <TabsTrigger value="bar">Доходы vs Расходы</TabsTrigger>
          <TabsTrigger value="pie">Категории расходов</TabsTrigger>
        </TabsList>

        <TabsContent value="balance">
          <ChartCard title="Динамика баланса">
            {balanceData.length === 0 ? (
              <EmptyChart />
            ) : (
              <ChartArea>
                <ResponsiveContainer width="100%" height="100%">
                <LineChart data={balanceData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" className="text-xs" tick={{ fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} tick={{ fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }}
                    formatter={(value: number) => formatCurrency(value)}
                  />
                  <Line type="monotone" dataKey="balance" stroke="hsl(var(--profit))" strokeWidth={2} dot={false} name="Баланс" />
                </LineChart>
                </ResponsiveContainer>
              </ChartArea>
            )}
          </ChartCard>
        </TabsContent>

        <TabsContent value="bar">
          <ChartCard title="Доходы и расходы по дням">
            {balanceData.length === 0 ? (
              <EmptyChart />
            ) : (
              <ChartArea>
                <ResponsiveContainer width="100%" height="100%">
                <BarChart data={balanceData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" tick={{ fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} tick={{ fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }}
                    formatter={(value: number) => formatCurrency(value)}
                  />
                  <Legend />
                  <Bar dataKey="income" fill="hsl(var(--profit))" name="Доход" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" fill="hsl(var(--loss))" name="Расход" radius={[4, 4, 0, 0]} />
                </BarChart>
                </ResponsiveContainer>
              </ChartArea>
            )}
          </ChartCard>
        </TabsContent>

        <TabsContent value="pie">
          <ChartCard title="Расходы по категориям">
            {pieData.length === 0 ? (
              <EmptyChart />
            ) : (
              <ChartArea>
                <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={40}
                    outerRadius={80}
                    paddingAngle={2}
                    dataKey="value"
                    label={({ name, percentage }) => `${name} (${percentage.toFixed(0)}%)`}
                  >
                    {pieData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => formatCurrency(value)} />
                </PieChart>
                </ResponsiveContainer>
              </ChartArea>
            )}
          </ChartCard>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ChartArea({ children }: { children: React.ReactNode }) {
  return <div className="h-[260px] sm:h-[350px]">{children}</div>;
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function EmptyChart() {
  return (
    <div className="flex h-[260px] items-center justify-center text-muted-foreground sm:h-[350px]">
      Нет данных за выбранный период
    </div>
  );
}
