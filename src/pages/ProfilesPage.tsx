import { useState, useEffect } from "react";
import {
  useProfiles, useCreateProfile, useUpdateProfile, useDeleteProfile,
} from "@/hooks/use-queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  getProfileStatusClass, getProfileStatusLabel, PROFILE_STATUS_LABELS,
} from "@/lib/utils";
import { Plus, Pencil, Trash2, User, Phone, Loader2 } from "lucide-react";
import type { Profile, ProfileStatus } from "@/types";

export function ProfilesPage() {
  const { data: profiles = [], isLoading } = useProfiles();
  const deleteMut = useDeleteProfile();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const handleDelete = async () => {
    if (!deleteId) return;
    await deleteMut.mutateAsync(deleteId);
    setDeleteId(null);
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (profile: Profile) => {
    setEditing(profile);
    setFormOpen(true);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            Управление контактами и клиентами. Профили можно привязать к записям в календаре.
          </p>
        </div>
        <Button onClick={openCreate} className="gap-2 w-full sm:w-auto shrink-0">
          <Plus className="h-4 w-4" />
          Добавить профиль
        </Button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Загрузка...</p>
      ) : profiles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <User className="mb-3 h-10 w-10 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">Профилей пока нет</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={openCreate}>
              Создать первый профиль
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {profiles.map((profile) => (
            <Card key={profile.id} className="overflow-hidden">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{profile.full_name}</h3>
                      <Badge
                        variant="outline"
                        className={`text-[10px] border ${getProfileStatusClass(profile.status)}`}
                      >
                        {getProfileStatusLabel(profile.status)}
                      </Badge>
                    </div>
                    {profile.phone && (
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Phone className="h-3.5 w-3.5" />
                        {profile.phone}
                      </p>
                    )}
                    {profile.description && (
                      <p className="mt-2 text-sm text-muted-foreground line-clamp-2">
                        {profile.description}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(profile)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => setDeleteId(profile.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ProfileFormDialog
        open={formOpen}
        profile={editing}
        onClose={() => { setFormOpen(false); setEditing(null); }}
      />

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить профиль?</AlertDialogTitle>
            <AlertDialogDescription>
              Профиль будет удалён. Привязанные записи сохранятся, но связь с профилем будет снята.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ProfileFormDialog({
  open, profile, onClose,
}: {
  open: boolean;
  profile: Profile | null;
  onClose: () => void;
}) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ProfileStatus>("medium");
  const [pending, setPending] = useState(false);

  const createMut = useCreateProfile();
  const updateMut = useUpdateProfile();
  const isEdit = !!profile;

  useEffect(() => {
    if (open) {
      setFullName(profile?.full_name ?? "");
      setPhone(profile?.phone ?? "");
      setDescription(profile?.description ?? "");
      setStatus(profile?.status ?? "medium");
    }
  }, [open, profile]);

  const handleSubmit = async () => {
    if (!fullName.trim()) return;
    setPending(true);
    try {
      const data = {
        full_name: fullName.trim(),
        phone: phone.trim(),
        description: description.trim(),
        status,
      };
      if (isEdit) {
        await updateMut.mutateAsync({ id: profile.id, ...data });
      } else {
        await createMut.mutateAsync(data);
      }
      onClose();
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Редактировать профиль" : "Новый профиль"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>ФИО *</Label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Иванов Иван Иванович"
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label>Номер телефона</Label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+7 (999) 000-00-00"
              type="tel"
            />
          </div>
          <div className="space-y-2">
            <Label>Описание</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Дополнительная информация о клиенте..."
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label>Статус</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as ProfileStatus)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PROFILE_STATUS_LABELS) as ProfileStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {PROFILE_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            className="w-full"
            onClick={handleSubmit}
            disabled={pending || !fullName.trim()}
          >
            {pending && <Loader2 className="animate-spin" />}
            {isEdit ? "Сохранить" : "Создать"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
