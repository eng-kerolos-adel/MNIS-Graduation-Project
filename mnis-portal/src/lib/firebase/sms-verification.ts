"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  RecaptchaVerifier,
  connectAuthEmulator,
  getAuth,
  signInWithPhoneNumber,
  signOut,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth";
import { firebaseConfig, isFirebaseConfigured, useFirebaseEmulators } from "./config";

/**
 * SMS one-time codes for staff two-factor authentication, sent and checked by Firebase Phone Auth.
 *
 * Runs on a dedicated secondary Firebase app so the phone sign-in never replaces the staff
 * custom-token session that powers real-time Firestore listeners. The resulting ID token is
 * handed to the MNIS API, which checks the verified number; the phone session is then signed out.
 */
const SMS_APP_NAME = "mnis-sms-verification";
let emulatorConnected = false;

function smsAuth(): Auth {
  if (typeof window === "undefined" || !isFirebaseConfigured) {
    throw new Error("FIREBASE_NOT_CONFIGURED");
  }
  const app: FirebaseApp =
    getApps().find((a) => a.name === SMS_APP_NAME) ?? initializeApp(firebaseConfig, SMS_APP_NAME);
  const auth = getAuth(app);
  if (useFirebaseEmulators && !emulatorConnected) {
    emulatorConnected = true;
    try {
      connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    } catch {
      /* already connected */
    }
  }
  return auth;
}

export interface SmsSession {
  confirmation: ConfirmationResult;
  dispose: () => void;
}

/** Sends a code to `phoneE164`. `containerId` is an empty element used by the invisible reCAPTCHA. */
export async function sendSmsCode(phoneE164: string, containerId: string, locale: "ar" | "en"): Promise<SmsSession> {
  const auth = smsAuth();
  auth.languageCode = locale;
  const verifier = new RecaptchaVerifier(auth, containerId, { size: "invisible" });
  try {
    const confirmation = await signInWithPhoneNumber(auth, phoneE164, verifier);
    return { confirmation, dispose: () => verifier.clear() };
  } catch (e) {
    verifier.clear();
    throw e;
  }
}

/** Confirms the 6-digit code and returns a fresh Firebase ID token proving control of the number. */
export async function confirmSmsCode(session: SmsSession, code: string): Promise<string> {
  const auth = smsAuth();
  try {
    const cred = await session.confirmation.confirm(code.trim());
    return await cred.user.getIdToken(true);
  } finally {
    session.dispose();
    await signOut(auth).catch(() => undefined);
  }
}

/** Maps Firebase Phone Auth errors to the API-style codes the toast handler understands. */
export function smsErrorCode(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  if (code.includes("invalid-verification-code")) return "INVALID_MFA_CODE";
  if (code.includes("code-expired")) return "MFA_SMS_EXPIRED";
  if (code.includes("too-many-requests") || code.includes("quota-exceeded")) return "TOO_MANY_REQUESTS";
  if (code.includes("invalid-phone-number")) return "INVALID_PHONE_NUMBER";
  return "SMS_SEND_FAILED";
}
