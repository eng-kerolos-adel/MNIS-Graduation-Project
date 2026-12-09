export type NfcCardTypeTag = "MIFARE_1K" | "MIFARE_UL" | "UNSUPPORTED";

export interface NfcPingReply {
  ok: boolean;
  cmd: "PING";
  chip: string;
  fw: string;
  proto: string;
  auto: boolean;
}

export interface NfcInfoReply {
  ok: boolean;
  cmd: "INFO";
  uid: string;
  uidLen: number;
  sak: string;
  type: NfcCardTypeTag;
  typeName: string;
}

export interface NfcReadReply {
  ok: boolean;
  cmd?: "READ";
  event?: "CARD";
  uid: string;
  sak: string;
  type: NfcCardTypeTag;
  mem: string;
  token: string;
}

export interface NfcWriteReply {
  ok: boolean;
  cmd: "WRITE";
  verified: boolean;
  locked?: boolean;
  uid: string;
  type: NfcCardTypeTag;
  mem: string;
  token: string;
}

export interface NfcLockWriteReply {
  ok: boolean;
  cmd: "LOCKWRITE";
  verified: boolean;
  locked: boolean;
  keyVersion: number;
  uid: string;
  type: "MIFARE_1K";
  mem: string;
  token: string;
}

export interface NfcUnlockReply {
  ok: boolean;
  cmd: "UNLOCK";
  unlocked: boolean;
  uid: string;
}

export interface NfcAutoReply {
  ok: boolean;
  cmd: "AUTO";
  auto: boolean;
}

export interface NfcCardEvent {
  uid: string;
  sak: string;
  type: NfcCardTypeTag;
  mem: string;
  token: string;
}

export interface NfcTapEvent {
  uid: string;
  sak: string;
  type: NfcCardTypeTag;
}

interface SerialPortLike {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithSerial {
  serial?: {
    requestPort(options?: { filters?: Array<{ usbVendorId?: number }> }): Promise<SerialPortLike>;
  };
}

interface PendingCommand {
  expectedCmd: string;
  resolve: (data: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function isWebSerialSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean((navigator as unknown as NavigatorWithSerial).serial)
  );
}

/**
 * Chrome / Edge Web Serial driver for Arduino Nano + HW-147C (PN512)
 * running firmware protocol `MNIS-NFC-1` / `MNIS-NFC-2` at 115200 baud.
 */
export class WebSerialNfcDriver {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private readingTask: Promise<void> | null = null;
  private lineBuffer = "";
  private readonly decoder = new TextDecoder();
  private readonly encoder = new TextEncoder();

  private commandQueue: Promise<void> = Promise.resolve();
  private pending: PendingCommand | null = null;
  private readyResolver: ((fw: string) => void) | null = null;

  private cardListeners = new Set<(ev: NfcCardEvent) => void>();
  private tapListeners = new Set<(ev: NfcTapEvent) => void>();
  private errorListeners = new Set<(errMsg: string) => void>();
  private disconnectListeners = new Set<() => void>();

  get isConnected(): boolean {
    return this.port !== null;
  }

  onCardEvent(cb: (ev: NfcCardEvent) => void): () => void {
    this.cardListeners.add(cb);
    return () => this.cardListeners.delete(cb);
  }

  onTapEvent(cb: (ev: NfcTapEvent) => void): () => void {
    this.tapListeners.add(cb);
    return () => this.tapListeners.delete(cb);
  }

  onErrorEvent(cb: (msg: string) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  onDisconnect(cb: () => void): () => void {
    this.disconnectListeners.add(cb);
    return () => this.disconnectListeners.delete(cb);
  }

  private readonly handlePortDisconnect = () => {
    void this.cleanupPort(true);
  };

  async connect(): Promise<NfcPingReply> {
    if (!isWebSerialSupported()) {
      throw new Error("المتصفح لا يدعم Web Serial API (استخدم Chrome أو Edge على الكمبيوتر)");
    }
    if (this.port) {
      return this.ping();
    }

    const nav = navigator as unknown as NavigatorWithSerial;
    const port = await nav.serial!.requestPort();
    await port.open({ baudRate: 115200 });

    if (!port.readable || !port.writable) {
      await port.close().catch(() => undefined);
      throw new Error("تعذّر فتح قنوات القراءة والكتابة لمنفذ USB");
    }

    this.port = port;
    port.addEventListener?.("disconnect", this.handlePortDisconnect);
    this.reader = port.readable.getReader();
    this.writer = port.writable.getWriter();
    this.lineBuffer = "";

    const readyPromise = new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        this.readyResolver = null;
        resolve();
      }, 2400);
      this.readyResolver = () => {
        clearTimeout(timeout);
        this.readyResolver = null;
        resolve();
      };
    });

    this.readingTask = this.readLoop();
    await readyPromise;

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const reply = await this.ping();
        if (reply.ok) return reply;
        lastErr = new Error(`PN512 firmware check returned ${reply.fw}`);
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 450));
      }
    }

    await this.disconnect();
    throw lastErr instanceof Error
      ? lastErr
      : new Error("لم يستجب قارئ PN512 عبر منفذ USB");
  }

  async disconnect(): Promise<void> {
    await this.cleanupPort(false);
  }

  private async cleanupPort(notify: boolean): Promise<void> {
    const activePending = this.pending;
    this.pending = null;
    if (activePending) {
      clearTimeout(activePending.timer);
      activePending.reject(new Error("تم فصل القارئ عن المنفذ"));
    }

    const port = this.port;
    this.port = null;
    if (port) {
      port.removeEventListener?.("disconnect", this.handlePortDisconnect);
    }

    if (this.reader) {
      await this.reader.cancel().catch(() => undefined);
      try {
        this.reader.releaseLock();
      } catch {
        // ignore
      }
      this.reader = null;
    }

    if (this.writer) {
      await this.writer.close().catch(() => undefined);
      try {
        this.writer.releaseLock();
      } catch {
        // ignore
      }
      this.writer = null;
    }

    if (this.readingTask) {
      await this.readingTask.catch(() => undefined);
      this.readingTask = null;
    }

    if (port) {
      await port.close().catch(() => undefined);
    }

    this.lineBuffer = "";
    if (notify) {
      this.disconnectListeners.forEach((cb) => cb());
    }
  }

  private async readLoop(): Promise<void> {
    try {
      while (this.reader) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (!value) continue;
        this.lineBuffer += this.decoder.decode(value, { stream: true });
        let idx = this.lineBuffer.indexOf("\n");
        while (idx !== -1) {
          const line = this.lineBuffer.slice(0, idx).trim();
          this.lineBuffer = this.lineBuffer.slice(idx + 1);
          if (line.startsWith("{") && line.endsWith("}")) {
            this.handleJsonLine(line);
          }
          idx = this.lineBuffer.indexOf("\n");
        }
      }
    } catch {
      // Port disconnected or cancelled
    }
  }

  private handleJsonLine(line: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.event === "READY") {
      const fw = typeof msg.fw === "string" ? msg.fw : "";
      if (this.readyResolver) this.readyResolver(fw);
      return;
    }

    if (msg.event === "TAP" && msg.ok === true) {
      const ev: NfcTapEvent = {
        uid: String(msg.uid ?? ""),
        sak: String(msg.sak ?? ""),
        type: (msg.type as NfcCardTypeTag) ?? "UNSUPPORTED",
      };
      this.tapListeners.forEach((cb) => cb(ev));
      return;
    }

    if (msg.event === "CARD" && msg.ok === true) {
      const ev: NfcCardEvent = {
        uid: String(msg.uid ?? ""),
        sak: String(msg.sak ?? ""),
        type: (msg.type as NfcCardTypeTag) ?? "UNSUPPORTED",
        mem: String(msg.mem ?? ""),
        token: String(msg.token ?? ""),
      };
      this.cardListeners.forEach((cb) => cb(ev));
      return;
    }

    if (msg.event === "CARD_ERROR") {
      const err = String(msg.err ?? "CARD_ERROR");
      this.errorListeners.forEach((cb) => cb(err));
      return;
    }

    if (this.pending) {
      const cmd = typeof msg.cmd === "string" ? msg.cmd : "";
      if (
        cmd === this.pending.expectedCmd ||
        cmd === "UNKNOWN" ||
        cmd === "LINE"
      ) {
        const current = this.pending;
        this.pending = null;
        clearTimeout(current.timer);
        if (msg.ok === true) {
          current.resolve(msg);
        } else {
          const code = typeof msg.err === "string" ? msg.err : "COMMAND_FAILED";
          current.reject(new Error(code));
        }
      }
    }
  }

  private sendCommand(
    rawLine: string,
    expectedCmd: string,
    timeoutMs: number,
  ): Promise<Record<string, unknown>> {
    const task = this.commandQueue.then(async () => {
      if (!this.writer || !this.port) {
        throw new Error("القارئ غير متصل بمنفذ USB");
      }

      const payload = this.encoder.encode(`${rawLine}\n`);
      await this.writer.write(payload);

      return await new Promise<Record<string, unknown>>((resolve, reject) => {
        const timer = setTimeout(() => {
          if (this.pending && this.pending.expectedCmd === expectedCmd) {
            this.pending = null;
            reject(new Error("COMMAND_TIMEOUT"));
          }
        }, timeoutMs);

        this.pending = { expectedCmd, resolve, reject, timer };
      });
    });

    this.commandQueue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }

  async ping(): Promise<NfcPingReply> {
    const res = await this.sendCommand("PING", "PING", 2500);
    return res as unknown as NfcPingReply;
  }

  async info(): Promise<NfcInfoReply> {
    const res = await this.sendCommand("INFO", "INFO", 7500);
    return res as unknown as NfcInfoReply;
  }

  async read(keyAHex12?: string): Promise<NfcReadReply> {
    const cmd = keyAHex12
      ? `READ ${keyAHex12.trim().toUpperCase()}`
      : "READ";
    const res = await this.sendCommand(cmd, "READ", 7500);
    return res as unknown as NfcReadReply;
  }

  async write(uid: string, tokenHex64: string): Promise<NfcWriteReply> {
    const cleanUid = uid.replace(/[\s:-]+/g, "").toUpperCase();
    const cleanToken = tokenHex64.trim().toUpperCase();
    const res = await this.sendCommand(
      `WRITE ${cleanUid} ${cleanToken}`,
      "WRITE",
      8500,
    );
    return res as unknown as NfcWriteReply;
  }

  async lockWrite(
    uid: string,
    tokenHex64: string,
    keyAHex12: string,
    keyBHex12: string,
  ): Promise<NfcLockWriteReply> {
    const cleanUid = uid.replace(/[\s:-]+/g, "").toUpperCase();
    const cleanToken = tokenHex64.trim().toUpperCase();
    const cleanKeyA = keyAHex12.trim().toUpperCase();
    const cleanKeyB = keyBHex12.trim().toUpperCase();
    const res = await this.sendCommand(
      `LOCKWRITE ${cleanUid} ${cleanToken} ${cleanKeyA} ${cleanKeyB}`,
      "LOCKWRITE",
      10500,
    );
    return res as unknown as NfcLockWriteReply;
  }

  async unlock(uid: string, keyBHex12: string): Promise<NfcUnlockReply> {
    const cleanUid = uid.replace(/[\s:-]+/g, "").toUpperCase();
    const cleanKeyB = keyBHex12.trim().toUpperCase();
    const res = await this.sendCommand(
      `UNLOCK ${cleanUid} ${cleanKeyB}`,
      "UNLOCK",
      9000,
    );
    return res as unknown as NfcUnlockReply;
  }

  async setAuto(enabled: boolean): Promise<NfcAutoReply> {
    const res = await this.sendCommand(
      enabled ? "AUTO ON" : "AUTO OFF",
      "AUTO",
      2500,
    );
    return res as unknown as NfcAutoReply;
  }
}
