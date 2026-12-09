"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useApiError } from "@/lib/api/useApiError";
import { api } from "@/lib/data/service";
import {
  isWebSerialSupported,
  WebSerialNfcDriver,
  type NfcCardEvent,
  type NfcCardTypeTag,
  type NfcInfoReply,
  type NfcLockWriteReply,
  type NfcReadReply,
  type NfcTapEvent,
  type NfcUnlockReply,
  type NfcWriteReply,
} from "./webSerialNfc";

export interface ScannedCitizenSession {
  verified: boolean;
  uidMatched: boolean;
  cardId: string;
  cardType: string | null;
  keyVersion?: number;
  portalScope: string;
  route: string;
  scannedAt: string;
  patient: {
    id: string;
    mti: string;
    fullNameEn: string;
    fullNameAr: string;
    sex: string;
    birthDate: string;
    bloodType: string | null;
    governorate: string | null;
    insuranceActive: boolean;
  };
  roleSummary: Record<string, unknown>;
}

interface NfcReaderContextValue {
  supported: boolean;
  connected: boolean;
  connecting: boolean;
  busy: boolean;
  fwVersion: string | null;
  autoScan: boolean;
  lastScan: ScannedCitizenSession | null;
  connect: () => Promise<boolean>;
  disconnect: () => Promise<void>;
  readCardInfo: () => Promise<NfcInfoReply>;
  readCardToken: (keyAHex12?: string) => Promise<NfcReadReply>;
  writeCardToken: (uid: string, token: string) => Promise<NfcWriteReply>;
  lockWriteCardToken: (
    uid: string,
    token: string,
    keyAHex12: string,
    keyBHex12: string,
  ) => Promise<NfcLockWriteReply>;
  unlockCard: (uid: string, keyBHex12: string) => Promise<NfcUnlockReply>;
  toggleAutoScan: (next?: boolean) => Promise<void>;
  scanAndRoute: () => Promise<ScannedCitizenSession | null>;
}

const NfcReaderContext = createContext<NfcReaderContextValue | null>(null);

function friendlyHardwareError(err: unknown, ar: boolean): string {
  const code = err instanceof Error ? err.message : String(err ?? "");
  switch (code) {
    case "NO_CARD_DETECTED":
      return ar
        ? "لم يتم اكتشاف كارت على القارئ خلال المهلة — ضع الكارت فوق الهوائي وأعد المحاولة"
        : "No card detected on PN512 reader — place card on antenna and retry";
    case "UNSUPPORTED_CARD_TYPE":
    case "LOCK_REQUIRES_MIFARE_1K":
      return ar
        ? "نوع الكارت غير مدعوم للقفل — استخدم MIFARE Classic 1KB أو MIFARE Ultralight"
        : "Unsupported card type — use MIFARE Classic 1KB or Ultralight";
    case "UID_MISMATCH":
      return ar
        ? "تم تبديل الكارت! الـ UID الموضوع على القارئ لا يطابق الكارت المحجوز"
        : "Card swapped! UID on reader does not match prepared card";
    case "AUTH_FAILED_WITH_KEYB_AND_DEFAULT":
      return ar
        ? "تعذّرت مصادقة القطاع 1 — تأكد أن الكارت جديد أو مهيأ بمفاتيح MNIS"
        : "Sector 1 auth failed — card may be locked by an unknown key";
    case "AUTH_KEYB_FAILED":
      return ar
        ? "مفتاح الإدارة (Key B) غير مطابق لهذا الكارت"
        : "Admin Key B authentication failed for this card";
    case "TRAILER_LOCK_FAILED":
    case "POSTLOCK_KEYA_AUTH_FAILED":
    case "POSTLOCK_VERIFY_MISMATCH":
    case "READBACK_VERIFY_MISMATCH":
      return ar
        ? "فشل التحقق بعد الكتابة/القفل — ثبّت الكارت فوق الهوائي وأعد المحاولة"
        : "Post-write/lock verification failed — keep card steady and retry";
    case "WRITE_FAILED":
    case "READ_FAILED":
      return ar
        ? "تعذّرت قراءة/كتابة الذاكرة — تأكد من ثبات الكارت فوق القارئ ومطابقة المفتاح"
        : "Card memory read/write failed — check card steadiness and key";
    case "COMMAND_TIMEOUT":
      return ar
        ? "انتهت مهلة استجابة القارئ — تحقق من وصلة الـ USB"
        : "Reader command timeout — verify USB connection";
    default:
      return code || (ar ? "خطأ في قارئ NFC" : "NFC reader error");
  }
}

export function NfcReaderProvider({ children }: { children: ReactNode }) {
  const driverRef = useRef<WebSerialNfcDriver | null>(null);
  if (!driverRef.current && typeof window !== "undefined") {
    driverRef.current = new WebSerialNfcDriver();
  }

  const { user } = useAuth();
  const { locale } = useLocale();
  const { push } = useToast();
  const handleError = useApiError();
  const router = useRouter();
  const pathname = usePathname();
  const ar = locale === "ar";

  const [supported, setSupported] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fwVersion, setFwVersion] = useState<string | null>(null);
  const [autoScan, setAutoScan] = useState(false);
  const [lastScan, setLastScan] = useState<ScannedCitizenSession | null>(null);

  const scanLockRef = useRef(false);

  useEffect(() => {
    setSupported(isWebSerialSupported());
  }, []);

  const verifyAndRouteFromHardware = useCallback(
    async (uid: string, token: string, cardType?: string) => {
      if (!user) return null;
      const res = await api.scanHardwareNfcCard({ uid, token, cardType });
      setLastScan(res);
      const name = ar ? res.patient.fullNameAr : res.patient.fullNameEn;
      push(
        "success",
        ar ? `تم مسح بطاقة المواطن: ${name}` : `NFC Scanned: ${name}`,
        `MTI: ${res.patient.mti} • ${res.portalScope}`,
      );
      router.push(res.route);
      return res;
    },
    [user, ar, push, router],
  );

  const readAndScanSmart = useCallback(
    async (tapInfo?: { uid: string; type: NfcCardTypeTag }) => {
      const drv = driverRef.current;
      if (!drv || scanLockRef.current || !user) return null;
      scanLockRef.current = true;
      setBusy(true);
      try {
        const cardInfo = tapInfo ?? (await drv.info());
        let keyA: string | undefined;
        if (cardInfo.type === "MIFARE_1K") {
          const keyRes = await api.getHardwareReadKey(cardInfo.uid);
          if (keyRes.keyA) keyA = keyRes.keyA;
        }
        const readReply = await drv.read(keyA);
        return await verifyAndRouteFromHardware(
          readReply.uid,
          readReply.token,
          readReply.type,
        );
      } catch (err) {
        if (err instanceof Error && !err.message.includes(" ")) {
          push("error", friendlyHardwareError(err, ar));
        } else {
          handleError(err);
        }
        return null;
      } finally {
        setBusy(false);
        scanLockRef.current = false;
      }
    },
    [user, ar, push, handleError, verifyAndRouteFromHardware],
  );

  useEffect(() => {
    const drv = driverRef.current;
    if (!drv) return;

    const unsubTap = drv.onTapEvent((ev: NfcTapEvent) => {
      if (!user || pathname?.startsWith("/reception/register")) return;
      void readAndScanSmart({ uid: ev.uid, type: ev.type });
    });

    const unsubCard = drv.onCardEvent((ev: NfcCardEvent) => {
      if (!user || pathname?.startsWith("/reception/register")) return;
      if (scanLockRef.current) return;
      scanLockRef.current = true;
      void verifyAndRouteFromHardware(ev.uid, ev.token, ev.type)
        .catch(handleError)
        .finally(() => {
          scanLockRef.current = false;
        });
    });

    const unsubErr = drv.onErrorEvent((err) => {
      push("error", friendlyHardwareError(new Error(err), ar));
    });

    const unsubDisc = drv.onDisconnect(() => {
      setConnected(false);
      setFwVersion(null);
      setAutoScan(false);
      push("info", ar ? "تم فصل قارئ PN512 USB" : "PN512 USB reader disconnected");
    });

    return () => {
      unsubTap();
      unsubCard();
      unsubErr();
      unsubDisc();
    };
  }, [
    user,
    pathname,
    ar,
    push,
    handleError,
    readAndScanSmart,
    verifyAndRouteFromHardware,
  ]);

  const connect = useCallback(async () => {
    const drv = driverRef.current;
    if (!drv) return false;
    setConnecting(true);
    try {
      const reply = await drv.connect();
      setConnected(true);
      setFwVersion(reply.fw);
      setAutoScan(Boolean(reply.auto));
      push(
        "success",
        ar ? `تم ربط قارئ PN512 بنجاح (${reply.fw})` : `PN512 connected (${reply.fw})`,
      );
      return true;
    } catch (err) {
      if (err instanceof Error && err.name === "NotFoundError") {
        return false;
      }
      push("error", friendlyHardwareError(err, ar));
      return false;
    } finally {
      setConnecting(false);
    }
  }, [ar, push]);

  const disconnect = useCallback(async () => {
    const drv = driverRef.current;
    if (!drv) return;
    await drv.disconnect();
    setConnected(false);
    setFwVersion(null);
    setAutoScan(false);
  }, []);

  const readCardInfo = useCallback(async () => {
    const drv = driverRef.current;
    if (!drv || !drv.isConnected) {
      throw new Error(ar ? "القارئ غير متصل" : "Reader not connected");
    }
    setBusy(true);
    try {
      return await drv.info();
    } catch (err) {
      throw new Error(friendlyHardwareError(err, ar));
    } finally {
      setBusy(false);
    }
  }, [ar]);

  const readCardToken = useCallback(
    async (keyAHex12?: string) => {
      const drv = driverRef.current;
      if (!drv || !drv.isConnected) {
        throw new Error(ar ? "القارئ غير متصل" : "Reader not connected");
      }
      setBusy(true);
      try {
        return await drv.read(keyAHex12);
      } catch (err) {
        throw new Error(friendlyHardwareError(err, ar));
      } finally {
        setBusy(false);
      }
    },
    [ar],
  );

  const writeCardToken = useCallback(
    async (uid: string, token: string) => {
      const drv = driverRef.current;
      if (!drv || !drv.isConnected) {
        throw new Error(ar ? "القارئ غير متصل" : "Reader not connected");
      }
      setBusy(true);
      try {
        return await drv.write(uid, token);
      } catch (err) {
        throw new Error(friendlyHardwareError(err, ar));
      } finally {
        setBusy(false);
      }
    },
    [ar],
  );

  const lockWriteCardToken = useCallback(
    async (uid: string, token: string, keyAHex12: string, keyBHex12: string) => {
      const drv = driverRef.current;
      if (!drv || !drv.isConnected) {
        throw new Error(ar ? "القارئ غير متصل" : "Reader not connected");
      }
      setBusy(true);
      try {
        return await drv.lockWrite(uid, token, keyAHex12, keyBHex12);
      } catch (err) {
        throw new Error(friendlyHardwareError(err, ar));
      } finally {
        setBusy(false);
      }
    },
    [ar],
  );

  const unlockCard = useCallback(
    async (uid: string, keyBHex12: string) => {
      const drv = driverRef.current;
      if (!drv || !drv.isConnected) {
        throw new Error(ar ? "القارئ غير متصل" : "Reader not connected");
      }
      setBusy(true);
      try {
        return await drv.unlock(uid, keyBHex12);
      } catch (err) {
        throw new Error(friendlyHardwareError(err, ar));
      } finally {
        setBusy(false);
      }
    },
    [ar],
  );

  const toggleAutoScan = useCallback(
    async (next?: boolean) => {
      const drv = driverRef.current;
      if (!drv || !drv.isConnected) return;
      const target = next ?? !autoScan;
      setBusy(true);
      try {
        const res = await drv.setAuto(target);
        setAutoScan(res.auto);
        push(
          "info",
          res.auto
            ? ar
              ? "تم تفعيل المسح التلقائي عند وضع الكارت"
              : "Auto-scan enabled on card tap"
            : ar
              ? "تم إيقاف المسح التلقائي"
              : "Auto-scan disabled",
        );
      } catch (err) {
        push("error", friendlyHardwareError(err, ar));
      } finally {
        setBusy(false);
      }
    },
    [autoScan, ar, push],
  );

  const scanAndRoute = useCallback(async () => {
    const drv = driverRef.current;
    if (!drv) return null;
    if (!drv.isConnected) {
      const ok = await connect();
      if (!ok) return null;
    }
    return await readAndScanSmart();
  }, [connect, readAndScanSmart]);

  return (
    <NfcReaderContext.Provider
      value={{
        supported,
        connected,
        connecting,
        busy,
        fwVersion,
        autoScan,
        lastScan,
        connect,
        disconnect,
        readCardInfo,
        readCardToken,
        writeCardToken,
        lockWriteCardToken,
        unlockCard,
        toggleAutoScan,
        scanAndRoute,
      }}
    >
      {children}
    </NfcReaderContext.Provider>
  );
}

export function useNfcReader() {
  const ctx = useContext(NfcReaderContext);
  if (!ctx) {
    throw new Error("useNfcReader must be used inside NfcReaderProvider");
  }
  return ctx;
}
