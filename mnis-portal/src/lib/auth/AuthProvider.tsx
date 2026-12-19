"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  TAB_USER_KEY,
  clearTabSession,
  getAccessToken,
  getTabRefreshToken,
  refreshSession,
  request,
  setOnUnauthorized,
  setSessionTokens,
} from "@/lib/api/client";
import { signOutFirebaseSession, syncFirebaseAuthSession } from "@/lib/firebase/auth-bridge";
import { clearPageCache } from "@/lib/hooks/useCachedState";

export type Role = "DOCTOR" | "PHARMACIST" | "LAB_TECH" | "HOSPITAL_STAFF" | "EXECUTIVE" | "ADMIN" | "RECEPTIONIST" | "PATIENT";

export interface SessionUser {
  id: string;
  email: string | null;
  role: Role;
  fullNameEn: string;
  fullNameAr: string;
  licenseNo?: string | null;
  specialityEn?: string | null;
  specialityAr?: string | null;
  facilityEn?: string | null;
  facilityAr?: string | null;
  governorate?: string | null;
  city?: string | null;
  district?: string | null;
  addressEn?: string | null;
  addressAr?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  patientId: string | null;
  mustChangePassword: boolean;
}

/** Returned by /auth/login instead of tokens when the account has SMS two-factor authentication. */
export interface MfaChallenge {
  mfaRequired: true;
  mfaToken: string;
  method: "SMS";
  phoneE164: string;
  phoneMasked: string | null;
  expiresIn: number;
}

export type LoginResult = { status: "signed-in"; user: SessionUser } | { status: "mfa"; challenge: MfaChallenge };

type TokenResponse = { accessToken: string; refreshToken?: string; user: SessionUser };

type Ctx = {
  user: SessionUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<LoginResult>;
  completeMfa: (mfaToken: string, proof: { firebaseIdToken?: string; recoveryCode?: string }) => Promise<SessionUser>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
};

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  const clear = useCallback(() => {
    clearTabSession();
    clearPageCache();
    void signOutFirebaseSession();
    setUser(null);
  }, []);

  // Restore this tab's isolated session on reload (without touching other tabs' users).
  useEffect(() => {
    setOnUnauthorized(clear);
    let alive = true;
    (async () => {
      try {
        const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        if (params?.get("newSession") === "1") {
          clearTabSession();
          if (alive) setUser(null);
          return;
        }

        const hasAt = Boolean(getAccessToken());
        const hasRt = Boolean(getTabRefreshToken());

        // Show the app immediately from this tab's cached profile and re-validate in the background.
        // This only affects what the UI renders first: every API call is still authorised server-side,
        // and a revoked session is cleared below (or by the 401 handler) as soon as it is detected.
        const cachedRaw = typeof window !== "undefined" ? window.sessionStorage.getItem(TAB_USER_KEY) : null;
        if (cachedRaw && alive && (hasAt || hasRt)) {
          try {
            setUser(JSON.parse(cachedRaw) as SessionUser);
            setLoading(false);
          } catch { /* ignore malformed cache */ }
        }

        if (hasAt || (hasRt && (await refreshSession()))) {
          const me = await request<SessionUser>("/auth/me");
          if (alive) {
            setUser(me);
            if (typeof window !== "undefined") {
              window.sessionStorage.setItem(TAB_USER_KEY, JSON.stringify(me));
            }
            if (!me.mustChangePassword) {
              void syncFirebaseAuthSession();
            }
          }
        } else if (alive) {
          clearTabSession();
          setUser(null);
        }
      } catch {
        clearTabSession();
        if (alive) setUser(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; setOnUnauthorized(null); };
  }, [clear]);

  const startSession = useCallback((r: TokenResponse) => {
    setSessionTokens(r.accessToken, r.refreshToken ?? null);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(TAB_USER_KEY, JSON.stringify(r.user));
    }
    setUser(r.user);
    if (!r.user.mustChangePassword) {
      void syncFirebaseAuthSession();
    }
    return r.user;
  }, []);

  const login = useCallback(
    async (identifier: string, password: string): Promise<LoginResult> => {
      const r = await request<TokenResponse | MfaChallenge>("/auth/login", {
        method: "POST",
        body: { identifier, password },
      });
      if ("mfaRequired" in r) return { status: "mfa", challenge: r };
      return { status: "signed-in", user: startSession(r) };
    },
    [startSession]
  );

  const completeMfa = useCallback(
    async (mfaToken: string, proof: { firebaseIdToken?: string; recoveryCode?: string }) => {
      const r = await request<TokenResponse>("/auth/mfa/verify", { method: "POST", body: { mfaToken, ...proof } });
      return startSession(r);
    },
    [startSession]
  );

  const logout = useCallback(async () => {
    const rt = getTabRefreshToken();
    try {
      await request("/auth/logout", { method: "POST", body: rt ? { refreshToken: rt } : {} });
    } catch { /* still clear locally */ }
    clear();
  }, [clear]);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await request("/auth/change-password", { method: "POST", body: { currentPassword, newPassword } });
    clear(); // the server signed every session out; the user logs in again with the new password
  }, [clear]);

  const value = useMemo(
    () => ({ user, loading, login, completeMfa, logout, changePassword }),
    [user, loading, login, completeMfa, logout, changePassword]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
