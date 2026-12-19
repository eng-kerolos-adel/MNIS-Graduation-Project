"use client";

import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, MessageSquareText, ShieldCheck } from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useAuth, type MfaChallenge, type SessionUser } from "@/lib/auth/AuthProvider";
import { useApiError } from "@/lib/api/useApiError";
import { ApiError } from "@/lib/api/client";
import { confirmSmsCode, sendSmsCode, smsErrorCode, type SmsSession } from "@/lib/firebase/sms-verification";
import { Button } from "@/components/ui/Button";

const RESEND_SECONDS = 45;
const RECAPTCHA_ID = "mfa-login-recaptcha";

/** Second sign-in step for staff with SMS two-factor authentication (or a one-time recovery code). */
export function MfaLoginStep({
  challenge,
  onSignedIn,
  onCancel,
}: {
  challenge: MfaChallenge;
  onSignedIn: (user: SessionUser) => void;
  onCancel: () => void;
}) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const { completeMfa } = useAuth();
  const handleError = useApiError();
  const [mode, setMode] = useState<"sms" | "recovery">("sms");
  const [session, setSession] = useState<SmsSession | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // The server-side challenge expires; send the user back to the password step when it does.
  useEffect(() => {
    const t = setTimeout(onCancel, challenge.expiresIn * 1000);
    return () => clearTimeout(t);
  }, [challenge, onCancel]);

  async function sendCode() {
    setBusy(true);
    try {
      session?.dispose();
      setSession(await sendSmsCode(challenge.phoneE164, RECAPTCHA_ID, locale));
      setCode("");
      setResendIn(RESEND_SECONDS);
    } catch (e) {
      handleError(new ApiError(400, smsErrorCode(e)));
    } finally {
      setBusy(false);
    }
  }

  async function verifySms(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    try {
      const firebaseIdToken = await confirmSmsCode(session, code).catch((err) => {
        throw new ApiError(400, smsErrorCode(err));
      });
      setSession(null);
      onSignedIn(await completeMfa(challenge.mfaToken, { firebaseIdToken }));
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function verifyRecovery(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onSignedIn(await completeMfa(challenge.mfaToken, { recoveryCode: recoveryCode.trim() }));
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "h-12 w-full rounded-lg bg-surface-container-low px-3 text-center text-lg font-bold tracking-[0.3em] outline-none focus:ring-2 focus:ring-secondary/50";

  return (
    <div className="flex w-full flex-col gap-5 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-7 shadow-level-2">
      <div className="flex flex-col gap-1 text-center">
        <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-on-primary">
          <ShieldCheck className="h-6 w-6" />
        </span>
        <h1 className="text-xl font-bold text-primary">{ar ? "التحقق بخطوتين" : "Two-step verification"}</h1>
        <p className="text-sm text-on-surface-variant">
          {mode === "sms"
            ? ar
              ? `سنرسل رمز تحقق في رسالة SMS إلى الرقم ${challenge.phoneMasked ?? ""}`
              : `We'll text a verification code to ${challenge.phoneMasked ?? "your phone"}`
            : ar
              ? "أدخل أحد رموز الاسترداد التي حفظتها عند تفعيل التحقق بخطوتين. كل رمز يُستخدم مرة واحدة."
              : "Enter one of the recovery codes you saved when you turned on two-step verification. Each code works once."}
        </p>
      </div>

      {mode === "sms" ? (
        <form onSubmit={verifySms} className="flex flex-col gap-4">
          {session && (
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-on-surface">
              {ar ? "رمز التحقق" : "Verification code"}
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                autoFocus
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className={inputClass}
              />
            </label>
          )}
          {session ? (
            <>
              <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6}>
                {ar ? "تأكيد ودخول" : "Verify and sign in"}
              </Button>
              <button
                type="button"
                onClick={sendCode}
                disabled={busy || resendIn > 0}
                className="text-xs font-semibold text-secondary disabled:text-on-surface-variant"
              >
                {resendIn > 0
                  ? ar
                    ? `إعادة الإرسال بعد ${resendIn} ثانية`
                    : `Resend in ${resendIn}s`
                  : ar
                    ? "إعادة إرسال الرمز"
                    : "Resend code"}
              </button>
            </>
          ) : (
            <Button type="button" size="lg" loading={busy} onClick={sendCode}>
              <MessageSquareText className="h-4 w-4" />
              {ar ? "أرسل الرمز" : "Send code"}
            </Button>
          )}
        </form>
      ) : (
        <form onSubmit={verifyRecovery} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-on-surface">
            {ar ? "رمز الاسترداد" : "Recovery code"}
            <input
              required
              autoFocus
              dir="ltr"
              placeholder="XXXXX-XXXXX"
              maxLength={20}
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
              className={inputClass}
            />
          </label>
          <Button type="submit" size="lg" loading={busy}>
            <KeyRound className="h-4 w-4" />
            {ar ? "دخول برمز الاسترداد" : "Sign in with recovery code"}
          </Button>
        </form>
      )}

      <div id={RECAPTCHA_ID} />

      <div className="flex items-center justify-between text-xs font-semibold">
        <button type="button" onClick={() => setMode(mode === "sms" ? "recovery" : "sms")} className="text-secondary">
          {mode === "sms"
            ? ar
              ? "لا تصلني الرسالة؟ استخدم رمز استرداد"
              : "No SMS? Use a recovery code"
            : ar
              ? "الرجوع إلى رسالة SMS"
              : "Back to SMS"}
        </button>
        <button type="button" onClick={onCancel} className="text-on-surface-variant">
          {ar ? "رجوع" : "Back"}
        </button>
      </div>
    </div>
  );
}
