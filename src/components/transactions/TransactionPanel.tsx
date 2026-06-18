import { useState, useEffect } from "react";
import { useUIStore } from "@/store";
import {
  useTransactions, useCreateTransaction, useUpdateTransaction, useDeleteTransaction,
  useCategories, useProfiles,
} from "@/hooks/use-queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  formatCurrency, formatDateLong, getProfitColor, isPastDate, getTodayString,
  getProfileStatusClass, getProfileStatusLabel,
} from "@/lib/utils";
import { X, Plus, Pencil, Trash2, ArrowDownLeft, ArrowUpRight, User } from "lucide-react";
import type { Transaction } from "@/types";

export function DayPanel() {
  const { selectedDate, isDayPanelOpen, setDayPanelOpen, setSelectedDate } = useUIStore();
  const { data: transactions = [], isLoading } = useTransactions(selectedDate);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  if (!isDayPanelOpen || !selectedDate) return null;

  const income = transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expense = transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const profit = income - expense;

  const close = () => {
    setDayPanelOpen(false);
    setSelectedDate(null);
    setShowForm(false);
    setEditingTx(null);
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={close} />
      <div className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-border bg-background shadow-2xl animate-in slide-in-from-right">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div>
            <h2 className="font-semibold capitalize">{formatDateLong(selectedDate)}</h2>
            <p className={`text-sm font-medium ${getProfitColor(profit)}`}>
              Итого: {formatCurrency(profit)}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={close}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex gap-4 border-b border-border px-4 py-3 text-sm">
          <div>
            <span className="text-muted-foreground">Доход </span>
            <span className="text-profit font-medium">{formatCurrency(income)}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Расход </span>
            <span className="text-loss font-medium">{formatCurrency(expense)}</span>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 space-y-3">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Загрузка...</p>
          ) : transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет записей за этот день</p>
          ) : (
            transactions.map((tx) => (
              <TransactionCard
                key={tx.id}
                tx={tx}
                onEdit={() => { setEditingTx(tx); setShowForm(true); }}
                onDelete={() => setDeleteId(tx.id)}
              />
            ))
          )}
        </div>

        <div className="border-t border-border p-4">
          <Button className="w-full gap-2" onClick={() => { setEditingTx(null); setShowForm(true); }}>
            <Plus className="h-4 w-4" />
            Добавить запись
          </Button>
        </div>
      </div>

      <TransactionFormDialog
        open={showForm}
        onClose={() => { setShowForm(false); setEditingTx(null); }}
        date={selectedDate}
        transaction={editingTx}
      />

      <DeleteConfirmDialog
        open={!!deleteId}
        id={deleteId}
        date={selectedDate}
        onClose={() => setDeleteId(null)}
      />
    </>
  );
}

function TransactionCard({ tx, onEdit, onDelete }: {
  tx: Transaction; onEdit: () => void; onDelete: () => void;
}) {
  return (
    <div className="group flex items-start gap-3 rounded-lg border border-border/50 p-3 transition-colors hover:bg-accent/30">
      <div className={`mt-0.5 rounded-full p-1.5 ${tx.type === "income" ? "bg-profit/10" : "bg-loss/10"}`}>
        {tx.type === "income"
          ? <ArrowUpRight className="h-3.5 w-3.5 text-profit" />
          : <ArrowDownLeft className="h-3.5 w-3.5 text-loss" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className={`font-semibold tabular-nums ${tx.type === "income" ? "text-profit" : "text-loss"}`}>
            {tx.type === "income" ? "+" : "-"}{formatCurrency(tx.amount)}
          </span>
          <Badge variant="secondary" className="text-[10px]">{tx.category_name}</Badge>
        </div>
        {tx.profile_name && (
          <div className="mt-1 flex items-center gap-1.5">
            <User className="h-3 w-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground truncate">{tx.profile_name}</span>
            {tx.profile_status && (
              <Badge
                variant="outline"
                className={`text-[9px] px-1 py-0 border ${getProfileStatusClass(tx.profile_status)}`}
              >
                {getProfileStatusLabel(tx.profile_status)}
              </Badge>
            )}
          </div>
        )}
        {tx.comment && <p className="mt-1 text-xs text-muted-foreground truncate">{tx.comment}</p>}
        <p className="mt-0.5 text-[10px] text-muted-foreground/60">{tx.time}</p>
      </div>
      <div className="flex gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onEdit}>
          <Pencil className="h-3 w-3" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={onDelete}>
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

export function TransactionFormDialog({
  open, onClose, date, transaction,
}: {
  open: boolean;
  onClose: () => void;
  date?: string;
  transaction?: Transaction | null;
}) {
  const txDate = date ?? transaction?.date ?? getTodayString();
  const [type, setType] = useState<"income" | "expense">(transaction?.type ?? "expense");
  const [amount, setAmount] = useState(transaction?.amount?.toString() ?? "");
  const [categoryId, setCategoryId] = useState(transaction?.category_id ?? "");
  const [comment, setComment] = useState(transaction?.comment ?? "");
  const [profileId, setProfileId] = useState(transaction?.profile_id ?? "");
  const [confirmPast, setConfirmPast] = useState(false);
  const [pending, setPending] = useState(false);

  const { data: categories = [] } = useCategories();
  const { data: profiles = [] } = useProfiles();
  const createMut = useCreateTransaction();
  const updateMut = useUpdateTransaction();

  const filteredCategories = categories.filter((c) => c.type === type);
  const isEdit = !!transaction;
  const needsConfirm = isEdit && isPastDate(txDate) && (
    transaction.amount !== parseFloat(amount) ||
    transaction.type !== type
  );

  useEffect(() => {
    if (open) {
      setType(transaction?.type ?? "expense");
      setAmount(transaction?.amount?.toString() ?? "");
      setCategoryId(transaction?.category_id ?? "");
      setComment(transaction?.comment ?? "");
      setProfileId(transaction?.profile_id ?? "");
      setConfirmPast(false);
    }
  }, [open, transaction]);

  const handleSubmit = async () => {
    if (!amount || !categoryId) return;
    if (needsConfirm && !confirmPast) {
      setConfirmPast(true);
      return;
    }
    setPending(true);
    try {
      const data = {
        type,
        amount: parseFloat(amount),
        category_id: categoryId,
        comment,
        date: txDate,
        profile_id: profileId || null,
      };
      if (isEdit) {
        await updateMut.mutateAsync({ id: transaction.id, ...data });
      } else {
        await createMut.mutateAsync(data);
      }
      onClose();
    } finally {
      setPending(false);
      setConfirmPast(false);
    }
  };

  return (
    <>
      <Dialog open={open && !confirmPast} onOpenChange={onClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Редактировать запись" : "Новая запись"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Button
                variant={type === "income" ? "default" : "outline"}
                className="flex-1"
                onClick={() => { setType("income"); setCategoryId(""); }}
              >
                Доход
              </Button>
              <Button
                variant={type === "expense" ? "default" : "outline"}
                className="flex-1"
                onClick={() => { setType("expense"); setCategoryId(""); }}
              >
                Расход
              </Button>
            </div>
            <div className="space-y-2">
              <Label>Сумма</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label>Категория</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger>
                  <SelectValue placeholder="Выберите категорию" />
                </SelectTrigger>
                <SelectContent>
                  {filteredCategories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Профиль</Label>
              <Select
                value={profileId || "__none__"}
                onValueChange={(v) => setProfileId(v === "__none__" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Без профиля" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Без профиля</SelectItem>
                  {profiles.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.full_name} ({getProfileStatusLabel(p.status)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Комментарий</Label>
              <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Необязательно" />
            </div>
            <Button className="w-full" onClick={handleSubmit} disabled={pending || !amount || !categoryId}>
              {isEdit ? "Сохранить" : "Добавить"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmPast} onOpenChange={() => setConfirmPast(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Подтверждение изменения</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите изменить данные за {formatDateLong(txDate)}? Это повлияет на всю статистику.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={handleSubmit}>Подтвердить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function NewTransactionDialog() {
  const { isNewTransactionOpen, setNewTransactionOpen } = useUIStore();
  return (
    <TransactionFormDialog
      open={isNewTransactionOpen}
      onClose={() => setNewTransactionOpen(false)}
    />
  );
}

function DeleteConfirmDialog({
  open, id, date, onClose,
}: {
  open: boolean;
  id: string | null;
  date: string;
  onClose: () => void;
}) {
  const deleteMut = useDeleteTransaction();
  const [step, setStep] = useState<"initial" | "past">("initial");

  useEffect(() => {
    if (open) setStep("initial");
  }, [open, id]);

  if (!id) return null;

  const needsPastConfirm = isPastDate(date);

  const executeDelete = async () => {
    try {
      await deleteMut.mutateAsync(id);
      onClose();
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  const handleConfirm = (e: React.MouseEvent) => {
    e.preventDefault();
    if (needsPastConfirm && step === "initial") {
      setStep("past");
      return;
    }
    void executeDelete();
  };

  return (
    <AlertDialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {step === "past" ? "Подтверждение удаления" : "Удалить запись?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {step === "past"
              ? `Вы уверены, что хотите изменить данные за ${formatDateLong(date)}? Это повлияет на всю статистику.`
              : "Это действие нельзя отменить."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onClose}>Отмена</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={deleteMut.isPending}
          >
            {deleteMut.isPending ? "Удаление..." : "Удалить"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
