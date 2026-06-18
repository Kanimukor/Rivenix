import { useState } from "react";
import { api } from "@/db/api";
import { useAuthStore } from "@/store";
import {
  useCategories, useCreateCategory, useDeleteCategory,
} from "@/hooks/use-queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Trash2, Plus, Loader2, RefreshCw } from "lucide-react";
import { generatePassword, MIN_PASSWORD_LENGTH } from "@/lib/password";

export function SettingsPage() {
  const phone = useAuthStore((s) => s.user?.phone);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {!phone && (
        <>
          <PasswordChangeSection />
          <Separator />
        </>
      )}
      <CategoriesSection />
    </div>
  );
}

function PasswordChangeSection() {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess(false);
    if (newPassword !== confirmPassword) {
      setError("Пароли не совпадают");
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Пароль должен быть не менее ${MIN_PASSWORD_LENGTH} символов`);
      return;
    }
    setLoading(true);
    try {
      await api.changePassword(oldPassword, newPassword);
      setSuccess(true);
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Смена пароля</CardTitle>
        <CardDescription>Измените пароль для входа в приложение</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Текущий пароль</Label>
            <Input type="password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Новый пароль</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => {
                  const p = generatePassword(16);
                  setNewPassword(p);
                  setConfirmPassword(p);
                }}
              >
                <RefreshCw className="h-3 w-3" />
                Сгенерировать
              </Button>
            </div>
            <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={MIN_PASSWORD_LENGTH} />
          </div>
          <div className="space-y-2">
            <Label>Подтвердите пароль</Label>
            <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {success && <p className="text-sm text-profit">Пароль успешно изменён</p>}
          <Button type="submit" disabled={loading}>
            {loading && <Loader2 className="animate-spin" />}
            Сменить пароль
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function CategoriesSection() {
  const { data: categories = [] } = useCategories();
  const createMut = useCreateCategory();
  const deleteMut = useDeleteCategory();
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"income" | "expense">("expense");

  const incomeCats = categories.filter((c) => c.type === "income");
  const expenseCats = categories.filter((c) => c.type === "expense");

  const handleAdd = async () => {
    if (!newName.trim()) return;
    await createMut.mutateAsync({ name: newName.trim(), type: newType });
    setNewName("");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Категории</CardTitle>
        <CardDescription>Управление категориями доходов и расходов</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <Input
            placeholder="Название категории"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Tabs value={newType} onValueChange={(v) => setNewType(v as "income" | "expense")}>
            <TabsList>
              <TabsTrigger value="income">Доход</TabsTrigger>
              <TabsTrigger value="expense">Расход</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button onClick={handleAdd} disabled={!newName.trim()}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        <Tabs defaultValue="expense">
          <TabsList>
            <TabsTrigger value="income">Доходы ({incomeCats.length})</TabsTrigger>
            <TabsTrigger value="expense">Расходы ({expenseCats.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="income">
            <CategoryList items={incomeCats} onDelete={(id) => deleteMut.mutate(id)} />
          </TabsContent>
          <TabsContent value="expense">
            <CategoryList items={expenseCats} onDelete={(id) => deleteMut.mutate(id)} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

function CategoryList({ items, onDelete }: {
  items: { id: string; name: string; is_default: boolean }[];
  onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-1">
      {items.map((c) => (
        <div key={c.id} className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-accent/30">
          <div className="flex items-center gap-2">
            <span className="text-sm">{c.name}</span>
            {c.is_default && <Badge variant="secondary" className="text-[10px]">по умолчанию</Badge>}
          </div>
          {!c.is_default && (
            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(c.id)}>
              <Trash2 className="h-3 w-3" />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
