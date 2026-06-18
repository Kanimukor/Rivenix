import { useState, useEffect, useCallback } from "react";
import { api } from "@/db/api";
import { useAuthStore } from "@/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrendingUp, Loader2 } from "lucide-react";
import { formatPhoneInput, isValidPhone } from "@/lib/phone";

type AuthStep = "phone" | "code";
type AuthPurpose = "login" | "register";

export function LoginPage() {
  const [mode, setMode] = useState<AuthPurpose>("login");
  const [step, setStep] = useState<AuthStep>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [devCode, setDevCode] = useState<string | null>(null);
  const setUser = useAuthStore((s) => s.setUser);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const resetForm = () => {
    setError("");
    setPhoneError("");
    setPhone("");
    setCode("");
    setStep("phone");
    setDevCode(null);
    setCooldown(0);
  };

  const getErrorMessage = (err: unknown) =>
    err instanceof Error ? err.message : String(err);

  const handleSendCode = useCallback(async () => {
    setError("");
    setPhoneError("");
    setDevCode(null);

    if (!isValidPhone(phone)) {
      setPhoneError("Введите номер в формате +7 (900) 123-45-67");
      return;
    }

    setLoading(true);
    try {
      const res = await api.sendSmsCode(phone, mode);
      setStep("code");
      setCode("");
      setCooldown(res.retry_after ?? 60);
      if (res.dev_code) setDevCode(res.dev_code);
    } catch (err) {
      const message = getErrorMessage(err);
      const retry = (err as Error & { retryAfter?: number }).retryAfter;
      if (retry) setCooldown(retry);
      if (message.includes("номер") || message.includes("Номер")) {
        setPhoneError(message);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, [phone, mode]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (code.trim().length !== 6) {
      setError("Введите 6-значный код из SMS");
      return;
    }

    setLoading(true);
    try {
      const res =
        mode === "register"
          ? await api.verifySmsRegister(phone, code.trim())
          : await api.verifySmsLogin(phone, code.trim());
      setUser({
        userId: res.user_id,
        username: res.username,
        phone: res.phone ?? undefined,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneChange = (value: string) => {
    setPhone(formatPhoneInput(value));
    if (phoneError) setPhoneError("");
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md border-border/50">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            <TrendingUp className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">Rivenix</CardTitle>
          <CardDescription>Учёт финансов компании / ИП</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            value={mode}
            onValueChange={(v) => {
              setMode(v as AuthPurpose);
              resetForm();
            }}
          >
            <TabsList className="grid w-full grid-cols-2 mb-4">
              <TabsTrigger value="login">Вход</TabsTrigger>
              <TabsTrigger value="register">Регистрация</TabsTrigger>
            </TabsList>

            {(["login", "register"] as const).map((tab) => (
              <TabsContent key={tab} value={tab}>
                {step === "phone" ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor={`${tab}-phone`}>Номер телефона</Label>
                      <Input
                        id={`${tab}-phone`}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        placeholder="+7 (900) 123-45-67"
                        autoFocus
                        aria-invalid={!!phoneError}
                        className={phoneError ? "border-destructive" : undefined}
                      />
                      {phoneError && (
                        <p className="text-sm text-destructive">{phoneError}</p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        На номер придёт SMS с кодом подтверждения
                      </p>
                    </div>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <Button
                      type="button"
                      className="w-full"
                      disabled={loading || cooldown > 0}
                      onClick={handleSendCode}
                    >
                      {loading && <Loader2 className="animate-spin" />}
                      {cooldown > 0 ? `Повторить через ${cooldown} с` : "Получить код"}
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleVerify} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor={`${tab}-code`}>Код из SMS</Label>
                      <Input
                        id={`${tab}-code`}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={code}
                        onChange={(e) =>
                          setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="000000"
                        className="text-center text-lg tracking-[0.3em]"
                        autoFocus
                        required
                      />
                      <p className="text-xs text-muted-foreground">
                        Код отправлен на {phone}
                      </p>
                      {devCode && (
                        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                          Dev-режим: код {devCode}
                        </p>
                      )}
                    </div>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <Button type="submit" className="w-full" disabled={loading}>
                      {loading && <Loader2 className="animate-spin" />}
                      {tab === "register" ? "Создать аккаунт" : "Войти"}
                    </Button>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        className="flex-1"
                        onClick={() => {
                          setStep("phone");
                          setCode("");
                          setError("");
                        }}
                      >
                        Изменить номер
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="flex-1"
                        disabled={loading || cooldown > 0}
                        onClick={handleSendCode}
                      >
                        {cooldown > 0 ? `${cooldown} с` : "Новый код"}
                      </Button>
                    </div>
                  </form>
                )}
                {tab === "register" && step === "phone" && (
                  <p className="mt-4 text-center text-xs text-muted-foreground">
                    У каждого пользователя — отдельный учёт финансов
                  </p>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
