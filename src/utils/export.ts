import type { Transaction } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";

export function exportToCSV(
  transactions: Transaction[],
  filename: string
): void {
  const headers = ["Дата", "Время", "Тип", "Сумма", "Категория", "Профиль", "Комментарий"];
  const rows = transactions.map((t) => [
    formatDate(t.date),
    t.time,
    t.type === "income" ? "Доход" : "Расход",
    t.amount.toString(),
    t.category_name,
    t.profile_name ?? "",
    `"${t.comment.replace(/"/g, '""')}"`,
  ]);

  const bom = "\uFEFF";
  const csv = bom + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function exportToPDF(
  transactions: Transaction[],
  title: string,
  startDate: string,
  endDate: string
): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");

  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text("Rivenix — Отчёт", 14, 20);
  doc.setFontSize(10);
  doc.text(`Период: ${formatDate(startDate)} — ${formatDate(endDate)}`, 14, 28);
  doc.text(title, 14, 34);

  const income = transactions
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + t.amount, 0);
  const expense = transactions
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + t.amount, 0);

  doc.text(`Доход: ${formatCurrency(income)}`, 14, 42);
  doc.text(`Расход: ${formatCurrency(expense)}`, 14, 48);
  doc.text(`Прибыль: ${formatCurrency(income - expense)}`, 14, 54);

  autoTable(doc, {
    startY: 62,
    head: [["Дата", "Тип", "Сумма", "Категория", "Профиль", "Комментарий"]],
    body: transactions.map((t) => [
      formatDate(t.date),
      t.type === "income" ? "Доход" : "Расход",
      formatCurrency(t.amount),
      t.category_name,
      t.profile_name ?? "—",
      t.comment,
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 30, 30] },
  });

  doc.save(`rivenix_${startDate}_${endDate}.pdf`);
}
