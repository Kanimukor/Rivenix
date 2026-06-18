import type {
  AuthResponse,
  Category,
  CategoryBreakdown,
  CategoryStat,
  CreateProfileInput,
  CreateTransactionInput,
  DailySummary,
  MonthlySummary,
  PeriodStats,
  Profile,
  Transaction,
  UpdateProfileInput,
  UpdateTransactionInput,
} from "@/types";

const API_BASE = import.meta.env.VITE_API_URL ?? "/api";

class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
    ...options,
  });

  if (res.status === 401 && path !== "/auth/me") {
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.error ?? "Не авторизован");
  }

  if (res.status === 429) {
    const body = await res.json().catch(() => null);
    const err = new ApiError(body?.error ?? "Подождите перед повторной отправкой");
    (err as ApiError & { retryAfter?: number }).retryAfter = body?.retry_after;
    throw err;
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.error ?? `Ошибка ${res.status}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

function qs(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const q = search.toString();
  return q ? `?${q}` : "";
}

export const api = {
  sendSmsCode: (phone: string, purpose: "login" | "register") =>
    request<{ ok: boolean; retry_after?: number; dev_code?: string }>(
      "/auth/sms/send",
      {
        method: "POST",
        body: JSON.stringify({ phone, purpose }),
      }
    ),

  verifySmsRegister: (phone: string, code: string) =>
    request<AuthResponse>("/auth/sms/verify-register", {
      method: "POST",
      body: JSON.stringify({ phone, code }),
    }),

  verifySmsLogin: (phone: string, code: string) =>
    request<AuthResponse>("/auth/sms/verify-login", {
      method: "POST",
      body: JSON.stringify({ phone, code }),
    }),

  login: (username: string, password: string) =>
    request<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  adminLogin: (username: string, password: string) =>
    request<AuthResponse>("/auth/admin/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  register: (username: string, password: string) =>
    request<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  logout: () =>
    request<void>("/auth/logout", {
      method: "POST",
    }),

  checkSession: async () => {
    try {
      return await request<AuthResponse>("/auth/me");
    } catch {
      return null;
    }
  },

  changePassword: (oldPassword: string, newPassword: string) =>
    request<void>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ oldPassword, newPassword }),
    }),

  getBalance: () => request<number>("/balance"),

  getTransactionsByDate: (date: string) =>
    request<Transaction[]>(`/transactions/by-date${qs({ date })}`),

  getTransactionsByRange: (startDate: string, endDate: string) =>
    request<Transaction[]>(
      `/transactions/by-range${qs({ startDate, endDate })}`
    ),

  createTransaction: (input: CreateTransactionInput) =>
    request<Transaction>("/transactions", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  updateTransaction: (input: UpdateTransactionInput) =>
    request<Transaction>("/transactions", {
      method: "PUT",
      body: JSON.stringify(input),
    }),

  deleteTransaction: (id: string) =>
    request<void>(`/transactions${qs({ id })}`, {
      method: "DELETE",
    }),

  getDailySummaries: (year: number, month: number) =>
    request<DailySummary[]>(`/summaries/daily${qs({ year, month })}`),

  getMonthlySummaries: (year: number) =>
    request<MonthlySummary[]>(`/summaries/monthly${qs({ year })}`),

  getStatistics: (period: string, startDate?: string, endDate?: string) =>
    request<PeriodStats[]>(
      `/statistics${qs({ period, startDate, endDate })}`
    ),

  getCategoryBreakdown: (
    startDate: string,
    endDate: string,
    transactionType: string
  ) =>
    request<CategoryBreakdown[]>(
      `/category-breakdown${qs({ startDate, endDate, transactionType })}`
    ),

  getCategories: () => request<Category[]>("/categories"),

  createCategory: (name: string, categoryType: string) =>
    request<Category>("/categories", {
      method: "POST",
      body: JSON.stringify({ name, categoryType }),
    }),

  deleteCategory: (id: string) =>
    request<void>(`/categories${qs({ id })}`, {
      method: "DELETE",
    }),

  searchTransactions: (query: string) =>
    request<Transaction[]>(`/search${qs({ query })}`),

  getProfiles: () => request<Profile[]>("/profiles"),

  createProfile: (input: CreateProfileInput) =>
    request<Profile>("/profiles", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  updateProfile: (input: UpdateProfileInput) =>
    request<Profile>("/profiles", {
      method: "PUT",
      body: JSON.stringify(input),
    }),

  deleteProfile: (id: string) =>
    request<void>(`/profiles${qs({ id })}`, {
      method: "DELETE",
    }),

  getCategoryStatistics: (
    categoryIds: string[],
    startDate?: string,
    endDate?: string
  ) =>
    request<CategoryStat[]>("/category-statistics", {
      method: "POST",
      body: JSON.stringify({ categoryIds, startDate, endDate }),
    }),
};
