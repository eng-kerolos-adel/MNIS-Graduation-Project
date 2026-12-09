"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { LocaleProvider } from "@/lib/i18n/LocaleProvider";
import { ToastProvider } from "@/lib/toast/ToastProvider";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { NfcReaderProvider } from "@/lib/nfc/NfcReaderProvider";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <LocaleProvider>
        <ToastProvider>
          <AuthProvider>
            <NfcReaderProvider>{children}</NfcReaderProvider>
          </AuthProvider>
        </ToastProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
}
