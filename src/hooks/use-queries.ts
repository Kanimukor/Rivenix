import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/db/api";
import type { CreateTransactionInput, CreateProfileInput, UpdateProfileInput, UpdateTransactionInput } from "@/types";

export const queryKeys = {
  balance: ["balance"] as const,
  transactions: (date: string) => ["transactions", date] as const,
  transactionsRange: (start: string, end: string) =>
    ["transactions", "range", start, end] as const,
  dailySummaries: (year: number, month: number) =>
    ["dailySummaries", year, month] as const,
  monthlySummaries: (year: number) => ["monthlySummaries", year] as const,
  statistics: (period: string, start?: string, end?: string) =>
    ["statistics", period, start, end] as const,
  categoryStatistics: (ids: string[], start?: string, end?: string) =>
    ["categoryStatistics", ids.join(","), start, end] as const,
  categoryBreakdown: (start: string, end: string, type: string) =>
    ["categoryBreakdown", start, end, type] as const,
  categories: ["categories"] as const,
  profiles: ["profiles"] as const,
  search: (query: string) => ["search", query] as const,
};

export function useBalance() {
  return useQuery({
    queryKey: queryKeys.balance,
    queryFn: api.getBalance,
    refetchInterval: 5000,
  });
}

export function useTransactions(date: string | null) {
  return useQuery({
    queryKey: queryKeys.transactions(date ?? ""),
    queryFn: () => api.getTransactionsByDate(date!),
    enabled: !!date,
  });
}

export function useTransactionsRange(start: string, end: string) {
  return useQuery({
    queryKey: queryKeys.transactionsRange(start, end),
    queryFn: () => api.getTransactionsByRange(start, end),
    enabled: !!start && !!end,
  });
}

export function useDailySummaries(year: number, month: number) {
  return useQuery({
    queryKey: queryKeys.dailySummaries(year, month),
    queryFn: () => api.getDailySummaries(year, month),
  });
}

export function useMonthlySummaries(year: number) {
  return useQuery({
    queryKey: queryKeys.monthlySummaries(year),
    queryFn: () => api.getMonthlySummaries(year),
  });
}

export function useStatistics(
  period: string,
  startDate?: string,
  endDate?: string,
  enabled = true
) {
  return useQuery({
    queryKey: queryKeys.statistics(period, startDate, endDate),
    queryFn: () => api.getStatistics(period, startDate, endDate),
    enabled: enabled && period !== "categories",
  });
}

export function useCategoryStatistics(
  categoryIds: string[],
  startDate?: string,
  endDate?: string
) {
  return useQuery({
    queryKey: queryKeys.categoryStatistics(categoryIds, startDate, endDate),
    queryFn: () => api.getCategoryStatistics(categoryIds, startDate, endDate),
    enabled: categoryIds.length > 0,
  });
}

export function useCategoryBreakdown(
  start: string,
  end: string,
  type: "income" | "expense"
) {
  return useQuery({
    queryKey: queryKeys.categoryBreakdown(start, end, type),
    queryFn: () => api.getCategoryBreakdown(start, end, type),
    enabled: !!start && !!end,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: api.getCategories,
  });
}

export function useProfiles() {
  return useQuery({
    queryKey: queryKeys.profiles,
    queryFn: api.getProfiles,
  });
}

export function useSearch(query: string) {
  return useQuery({
    queryKey: queryKeys.search(query),
    queryFn: () => api.searchTransactions(query),
    enabled: query.length >= 2,
  });
}

export function useCreateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTransactionInput) => api.createTransaction(input),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: queryKeys.balance });
      qc.invalidateQueries({ queryKey: queryKeys.transactions(vars.date) });
      const [y, m] = vars.date.split("-").map(Number);
      qc.invalidateQueries({ queryKey: queryKeys.dailySummaries(y, m) });
      qc.invalidateQueries({ queryKey: ["statistics"] });
      qc.invalidateQueries({ queryKey: ["monthlySummaries"] });
      qc.invalidateQueries({ queryKey: ["transactions", "range"] });
      qc.invalidateQueries({ queryKey: ["categoryBreakdown"] });
    },
  });
}

export function useUpdateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateTransactionInput) => api.updateTransaction(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.balance });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["dailySummaries"] });
      qc.invalidateQueries({ queryKey: ["statistics"] });
      qc.invalidateQueries({ queryKey: ["monthlySummaries"] });
      qc.invalidateQueries({ queryKey: ["transactions", "range"] });
      qc.invalidateQueries({ queryKey: ["categoryBreakdown"] });
    },
  });
}

export function useDeleteTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteTransaction(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.balance });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["dailySummaries"] });
      qc.invalidateQueries({ queryKey: ["statistics"] });
      qc.invalidateQueries({ queryKey: ["monthlySummaries"] });
      qc.invalidateQueries({ queryKey: ["transactions", "range"] });
      qc.invalidateQueries({ queryKey: ["categoryBreakdown"] });
    },
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, type }: { name: string; type: string }) =>
      api.createCategory(name, type),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteCategory(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

export function useCreateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProfileInput) => api.createProfile(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.profiles }),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) => api.updateProfile(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.profiles });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["search"] });
    },
  });
}

export function useDeleteProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteProfile(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.profiles });
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}
