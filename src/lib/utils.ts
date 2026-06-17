import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ProfileStatus } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  return `${d}.${m}.${y}`;
}

export function formatDateLong(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00");
  return date.toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function isPastDate(dateStr: string): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(dateStr + "T00:00:00");
  return date < today;
}

export function getTodayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const MONTH_NAMES = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];

export const MONTH_NAMES_SHORT = [
  "Янв", "Фев", "Мар", "Апр", "Май", "Июн",
  "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек",
];

export const WEEKDAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function getProfitColor(profit: number): string {
  if (profit > 0) return "text-profit";
  if (profit < 0) return "text-loss";
  return "text-neutral";
}

export function getProfitBg(profit: number): string {
  if (profit > 0) return "bg-profit/10 border-profit/20";
  if (profit < 0) return "bg-loss/10 border-loss/20";
  return "bg-neutral/10 border-neutral/20";
}

export const PROFILE_STATUS_LABELS: Record<ProfileStatus, string> = {
  high: "Высокий",
  medium: "Средний",
  low: "Низкий",
};

export function getProfileStatusLabel(status: ProfileStatus | null | undefined): string {
  if (!status) return "";
  return PROFILE_STATUS_LABELS[status] ?? status;
}

export function getProfileStatusClass(status: ProfileStatus | null | undefined): string {
  switch (status) {
    case "high":
      return "bg-destructive/15 text-destructive border-destructive/20";
    case "medium":
      return "bg-amber-500/15 text-amber-500 border-amber-500/20";
    case "low":
      return "bg-profit/15 text-profit border-profit/20";
    default:
      return "bg-muted text-muted-foreground";
  }
}
