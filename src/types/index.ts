export interface AuthResponse {
  user_id: string;
  username: string;
  phone?: string | null;
}

export type ProfileStatus = "high" | "medium" | "low";

export interface Profile {
  id: string;
  full_name: string;
  phone: string;
  description: string;
  status: ProfileStatus;
  created_at: string;
}

export interface CreateProfileInput {
  full_name: string;
  phone: string;
  description: string;
  status: ProfileStatus;
}

export interface UpdateProfileInput extends CreateProfileInput {
  id: string;
}

export interface Category {
  id: string;
  name: string;
  type: "income" | "expense";
  is_default: boolean;
}

export interface Transaction {
  id: string;
  type: "income" | "expense";
  amount: number;
  category_id: string;
  category_name: string;
  comment: string;
  date: string;
  time: string;
  created_at: string;
  profile_id: string | null;
  profile_name: string | null;
  profile_status: ProfileStatus | null;
}

export interface CreateTransactionInput {
  type: "income" | "expense";
  amount: number;
  category_id: string;
  comment: string;
  date: string;
  profile_id?: string | null;
}

export interface UpdateTransactionInput {
  id: string;
  type: "income" | "expense";
  amount: number;
  category_id: string;
  comment: string;
  date: string;
  profile_id?: string | null;
}

export interface DailySummary {
  date: string;
  income: number;
  expense: number;
  profit: number;
}

export interface MonthlySummary {
  year: number;
  month: number;
  income: number;
  expense: number;
  profit: number;
}

export interface PeriodStats {
  label: string;
  start_date: string;
  end_date: string;
  income: number;
  expense: number;
  profit: number;
  growth_percent: number | null;
}

export interface CategoryBreakdown {
  category_id: string;
  category_name: string;
  amount: number;
  percentage: number;
}

export interface CategoryStat {
  category_id: string;
  category_name: string;
  type: "income" | "expense";
  total: number;
  transaction_count: number;
}

export type ViewMode = "month" | "year";
export type AppPage = "calendar" | "statistics" | "analytics" | "search" | "profiles" | "settings";
export type StatsPeriod = "balance" | "week" | "month" | "year" | "categories";
export type ChartView = "balance" | "bar" | "pie";
