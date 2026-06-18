import { useState } from "react";
import { useUIStore } from "@/store";
import { useDailySummaries, useMonthlySummaries } from "@/hooks/use-queries";
import { Button } from "@/components/ui/button";
import {
  formatCurrency, MONTH_NAMES,
  WEEKDAY_NAMES, getProfitColor, getProfitBg, getTodayString,
} from "@/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { DailySummary } from "@/types";

export function CalendarView() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const { calendarView, setCalendarView, setSelectedDate, setDayPanelOpen } = useUIStore();

  const { data: dailySummaries = [] } = useDailySummaries(year, month);
  const { data: monthlySummaries = [] } = useMonthlySummaries(year);

  const summaryMap = new Map<string, DailySummary>();
  dailySummaries.forEach((s) => summaryMap.set(s.date, s));

  const navigate = (dir: -1 | 1) => {
    if (calendarView === "month") {
      let m = month + dir;
      let y = year;
      if (m < 1) { m = 12; y--; }
      if (m > 12) { m = 1; y++; }
      setMonth(m);
      setYear(y);
    } else {
      setYear(year + dir);
    }
  };

  const handleDayClick = (dateStr: string) => {
    setSelectedDate(dateStr);
    setDayPanelOpen(true);
  };

  const today = getTodayString();

  if (calendarView === "year") {
    return (
      <div className="space-y-4">
        <CalendarHeader
          label={String(year)}
          view={calendarView}
          onNavigate={navigate}
          onViewChange={setCalendarView}
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {MONTH_NAMES.map((name, i) => {
            const ms = monthlySummaries.find((m) => m.month === i + 1);
            const profit = ms?.profit ?? 0;
            return (
              <button
                key={name}
                onClick={() => { setMonth(i + 1); setCalendarView("month"); }}
                className={`rounded-xl border p-4 text-left transition-all hover:scale-[1.02] hover:shadow-md ${getProfitBg(profit)}`}
              >
                <p className="font-medium">{name}</p>
                {ms ? (
                  <div className="mt-2 space-y-1 text-xs">
                    <p className="text-profit">+{formatCurrency(ms.income)}</p>
                    <p className="text-loss">-{formatCurrency(ms.expense)}</p>
                    <p className={`font-semibold ${getProfitColor(profit)}`}>
                      {formatCurrency(profit)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">Нет данных</p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const firstDay = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  let startWeekday = firstDay.getDay() - 1;
  if (startWeekday < 0) startWeekday = 6;

  const cells: (number | null)[] = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="space-y-4">
      <CalendarHeader
        label={`${MONTH_NAMES[month - 1]} ${year}`}
        view={calendarView}
        onNavigate={navigate}
        onViewChange={setCalendarView}
      />

      <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
        {WEEKDAY_NAMES.map((d) => (
          <div key={d} className="py-1 text-center text-[10px] font-medium text-muted-foreground sm:py-2 sm:text-xs">
            {d}
          </div>
        ))}
        {cells.map((day, idx) => {
          if (day === null) return <div key={`empty-${idx}`} />;
          const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const summary = summaryMap.get(dateStr);
          const profit = summary?.profit ?? 0;
          const isToday = dateStr === today;

          return (
            <button
              key={dateStr}
              onClick={() => handleDayClick(dateStr)}
              className={`group relative flex min-h-[3.25rem] flex-col rounded-md border p-0.5 text-left transition-all hover:shadow-md sm:min-h-[80px] sm:rounded-lg sm:p-2 lg:min-h-[100px] ${
                isToday ? "border-primary ring-1 ring-primary/30" : "border-border/50"
              } ${summary ? getProfitBg(profit) : "hover:bg-accent/30"}`}
            >
              <span className={`text-xs font-medium sm:text-sm ${isToday ? "text-primary" : ""}`}>
                {day}
              </span>
              {summary && (
                <div className="mt-auto hidden space-y-0.5 sm:block">
                  {summary.income > 0 && (
                    <p className="text-[10px] text-profit truncate">+{formatCurrency(summary.income)}</p>
                  )}
                  {summary.expense > 0 && (
                    <p className="text-[10px] text-loss truncate">-{formatCurrency(summary.expense)}</p>
                  )}
                  <p className={`text-[10px] font-semibold ${getProfitColor(profit)}`}>
                    {formatCurrency(profit)}
                  </p>
                </div>
              )}
              {summary && profit !== 0 && (
                <span
                  className={`absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full sm:hidden ${
                    profit > 0 ? "bg-profit" : "bg-loss"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CalendarHeader({
  label, view, onNavigate, onViewChange,
}: {
  label: string;
  view: "month" | "year";
  onNavigate: (dir: -1 | 1) => void;
  onViewChange: (v: "month" | "year") => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center justify-center gap-1 sm:gap-2">
        <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => onNavigate(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="min-w-0 flex-1 text-center text-base font-semibold sm:min-w-[180px] sm:text-lg">{label}</h2>
        <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => onNavigate(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex justify-center gap-1">
        <Button
          variant={view === "month" ? "default" : "outline"}
          size="sm"
          className="flex-1 sm:flex-none"
          onClick={() => onViewChange("month")}
        >
          Месяц
        </Button>
        <Button
          variant={view === "year" ? "default" : "outline"}
          size="sm"
          className="flex-1 sm:flex-none"
          onClick={() => onViewChange("year")}
        >
          Год
        </Button>
      </div>
    </div>
  );
}
