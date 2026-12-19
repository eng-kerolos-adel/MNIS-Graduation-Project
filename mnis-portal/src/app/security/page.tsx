"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Copy, Download, KeyRound, MessageSquareText, ShieldCheck, ShieldOff } from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useApiError } from "@/lib/api/useApiError";
import { useToast } from "@/lib/toast/ToastProvider";
import { ApiError, request } from "@/lib/api/client";
import { ROLE_PORTAL, type PortalKey } from "@/lib/nav";
import { confirmSmsCode, sendSmsCode, smsErrorCode, type SmsSession } from "@/lib/firebase/sms-verification";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface MfaStatus {
  available: boolean;
  enabled: boolean;
  method: "SMS" | null;
  enabledAt: string | null;
  phoneMasked: string | null;
  recoveryCodesRemaining: number;
}

const RECAPTCHA_ID = "mfa-enroll-recaptcha";
const inputClass =
  "h-11 w-full rounded-lg bg-surface-container-low px-3 text-sm outline-none focus:ring-2 focus:ring-secondary/50";

/** Egyptian mobile (01XXXXXXXXX) or any E.164 number -> E.164. */
function toE164(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  if (/^01[0125]\d{8}$/.test(digits)) return `+2${digits}`;
  if (/^\+\d{10,15}$/.test(digits)) return digits;
  return null;
}

export default function SecurityPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const { user } = useAuth();
  const handleError = useApiError();
  const { push } = useToast();

  const portalKey: PortalKey = (() => {
    if (!user) return "doctor";
    if ((user.specialityEn ?? "").toUpperCase() === "CLINIC_ASSISTANT") return "doctor";
    return ROLE_PORTAL[user.role] ?? "doctor";
  })();

  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [phone, setPhone] = useState("");
  const [session, setSession] = useState<SmsSession | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await request<MfaStatus>("/auth/mfa"));
    } catch (e) {
      handleError(e);
    }
  }, [handleError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendCode() {
    const e164 = toE164(phone);
    if (!e164) return handleError(new ApiError(400, "INVALID_PHONE_NUMBER"));
    setBusy(true);
    try {
      session?.dispose();
      setSession(await sendSmsCode(e164, RECAPTCHA_ID, locale));
      setCode("");
    } catch (e) {
      handleError(new ApiError(400, smsErrorCode(e)));
    } finally {
      setBusy(false);
    }
  }

  async function enable(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    try {
      const firebaseIdToken = await confirmSmsCode(session, code).catch((err) => {
        throw new ApiError(400, smsErrorCode(err));
      });
      setSession(null);
      const r = await request<{ recoveryCodes: string[] }>("/auth/mfa/enable", {
        method: "POST",
        body: { firebaseIdToken },
      });
      setCodes(r.recoveryCodes);
      setPhone("");
      push("success", ar ? "تم تفعيل التحقق بخطوتين" : "Two-step verification is on");
      await load();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function withPassword(path: "/auth/mfa/disable" | "/auth/mfa/recovery-codes") {
    if (!password) return handleError(new ApiError(400, "INVALID_CREDENTIALS"));
    setBusy(true);
    try {
      const r = await request<{ recoveryCodes?: string[] }>(path, { method: "POST", body: { password } });
      setPassword("");
      if (r.recoveryCodes) setCodes(r.recoveryCodes);
      push(
        "success",
        path === "/auth/mfa/disable"
          ? ar
            ? "تم إيقاف التحقق بخطوتين"
            : "Two-step verification is off"
          : ar
            ? "تم إنشاء رموز استرداد جديدة — الرموز القديمة لم تعد صالحة"
            : "New recovery codes created — the old ones no longer work"
      );
      await load();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function copyCodes() {
    if (!codes) return;
    void navigator.clipboard.writeText(codes.join("\n"));
    push("success", ar ? "تم نسخ الرموز" : "Codes copied");
  }

  function downloadCodes() {
    if (!codes) return;
    const header = ar ? "رموز استرداد MNIS — كل رمز يُستخدم مرة واحدة" : "MNIS recovery codes — each code works once";
    const blob = new Blob([`${header}\n\n${codes.join("\n")}\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mnis-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell portal={portalKey}>
      <div className="flex flex-col gap-5">
        <PageHeader
          icon={ShieldCheck}
          title={ar ? "أمان الحساب" : "Account security"}
          badge={status ? (status.enabled ? (ar ? "التحقق بخطوتين مفعّل" : "2-step on") : ar ? "التحقق بخطوتين غير مفعّل" : "2-step off") : undefined}
        />

        {codes && (
          <Card className="border border-warning/40">
            <CardHeader>
              <CardTitle>{ar ? "احفظ رموز الاسترداد الآن" : "Save your recovery codes now"}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm text-on-surface-variant">
                {ar
                  ? "استخدم أحد هذه الرموز للدخول إذا لم تصلك رسالة SMS أو فقدت هاتفك. كل رمز يعمل مرة واحدة، ولن نعرضها مرة أخرى."
                  : "Use one of these codes to sign in if the SMS doesn't arrive or you lose your phone. Each code works once, and they won't be shown again."}
              </p>
              <div dir="ltr" className="grid grid-cols-2 gap-2 rounded-lg bg-surface-container-low p-4 font-mono text-sm font-bold sm:grid-cols-4">
                {codes.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" icon={<Copy className="h-4 w-4" />} onClick={copyCodes}>
                  {ar ? "نسخ" : "Copy"}
                </Button>
                <Button variant="outline" size="sm" icon={<Download className="h-4 w-4" />} onClick={downloadCodes}>
                  {ar ? "تنزيل" : "Download"}
                </Button>
                <Button size="sm" onClick={() => setCodes(null)}>
                  {ar ? "حفظتها" : "I've saved them"}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquareText className="h-5 w-5 text-primary" />
              {ar ? "التحقق بخطوتين عبر SMS" : "Two-step verification by SMS"}
              {status && (
                <Badge tone={status.enabled ? "success" : "neutral"}>
                  {status.enabled ? (ar ? "مفعّل" : "On") : ar ? "غير مفعّل" : "Off"}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-on-surface-variant">
              {ar
                ? "بعد إدخال كلمة المرور، نرسل رمزاً إلى هاتفك. حتى لو عرف أحد كلمة المرور، لن يستطيع الدخول بدون هاتفك."
                : "After your password, we text a code to your phone. Even if someone learns your password, they can't sign in without your phone."}
            </p>

            {status && !status.available && (
              <p className="text-sm font-semibold text-on-surface-variant">
                {ar ? "هذه الميزة متاحة لحسابات الكوادر فقط." : "This feature is available to staff accounts only."}
              </p>
            )}

            {status?.available && !status.enabled && (
              <form onSubmit={enable} className="flex max-w-md flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-on-surface">
                  {ar ? "رقم الموبايل" : "Mobile number"}
                  <input
                    dir="ltr"
                    inputMode="tel"
                    placeholder="01012345678"
                    value={phone}
                    disabled={Boolean(session)}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputClass}
                  />
                </label>
                {!session ? (
                  <Button type="button" loading={busy} onClick={sendCode} disabled={!phone}>
                    {ar ? "أرسل رمز التحقق" : "Send verification code"}
                  </Button>
                ) : (
                  <>
                    <label className="flex flex-col gap-1.5 text-sm font-semibold text-on-surface">
                      {ar ? "الرمز المرسل في الرسالة" : "Code from the text message"}
                      <input
                        dir="ltr"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        autoFocus
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                        className={`${inputClass} text-center text-lg font-bold tracking-[0.3em]`}
                      />
                    </label>
                    <div className="flex gap-2">
                      <Button type="submit" loading={busy} disabled={code.length !== 6}>
                        {ar ? "تفعيل" : "Turn on"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          session.dispose();
                          setSession(null);
                        }}
                      >
                        {ar ? "تغيير الرقم" : "Change number"}
                      </Button>
                    </div>
                  </>
                )}
              </form>
            )}

            {status?.enabled && (
              <div className="flex max-w-md flex-col gap-3">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-surface-container-low p-3">
                    <p className="text-xs text-on-surface-variant">{ar ? "الرقم" : "Phone"}</p>
                    <p dir="ltr" className="font-bold text-on-surface">
                      {status.phoneMasked}
                    </p>
                  </div>
                  <div className="rounded-lg bg-surface-container-low p-3">
                    <p className="text-xs text-on-surface-variant">{ar ? "رموز الاسترداد المتبقية" : "Recovery codes left"}</p>
                    <p className="font-bold text-on-surface">{status.recoveryCodesRemaining}</p>
                  </div>
                </div>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-on-surface">
                  {ar ? "كلمة المرور الحالية (للتأكيد)" : "Current password (to confirm)"}
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    loading={busy}
                    icon={<KeyRound className="h-4 w-4" />}
                    onClick={() => void withPassword("/auth/mfa/recovery-codes")}
                  >
                    {ar ? "رموز استرداد جديدة" : "New recovery codes"}
                  </Button>
                  <Button
                    variant="danger"
                    loading={busy}
                    icon={<ShieldOff className="h-4 w-4" />}
                    onClick={() => void withPassword("/auth/mfa/disable")}
                  >
                    {ar ? "إيقاف التحقق بخطوتين" : "Turn off"}
                  </Button>
                </div>
              </div>
            )}
            <div id={RECAPTCHA_ID} />
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
