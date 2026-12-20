"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, PackageCheck } from "lucide-react";
import { api, type StockOptionsItem } from "@/lib/data/service";
import { useApiError } from "@/lib/api/useApiError";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

/**
 * Dispensing a verified prescription: for every prescribed item the pharmacist picks the stock
 * line it comes from (only this pharmacy's unexpired stock is offered, best name match first).
 * The server takes the units, records the prices and files the insurance claim in one step.
 */
export function DispenseModal({
  rxId,
  ar,
  onClose,
  onDone,
}: {
  rxId: string | null;
  ar: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const handleError = useApiError();
  const [items, setItems] = useState<StockOptionsItem[] | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!rxId) return;
    setItems(null);
    api
      .getStockOptions(rxId)
      .then((rows) => {
        setItems(rows);
        const pre: Record<string, string> = {};
        for (const row of rows) {
          const best = row.options.find((o) => o.enough);
          if (best) pre[row.itemId] = best.id;
        }
        setChoice(pre);
      })
      .catch((e) => {
        handleError(e);
        onClose();
      });
  }, [rxId, handleError, onClose]);

  const total = useMemo(() => {
    if (!items) return 0;
    return items.reduce((sum, row) => {
      const opt = row.options.find((o) => o.id === choice[row.itemId]);
      return sum + (opt?.unitCost ?? 0) * row.quantity;
    }, 0);
  }, [items, choice]);

  const complete = !!items && items.every((row) => choice[row.itemId]);

  async function submit() {
    if (!rxId || !items) return;
    setBusy(true);
    try {
      await api.dispenseRx(
        rxId,
        items.map((row) => ({ itemId: row.itemId, inventoryId: choice[row.itemId] as string })),
      );
      onDone();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!rxId} onClose={onClose} title={ar ? "صرف الروشتة من مخزون الصيدلية" : "Dispense from pharmacy stock"} size="lg">
      {!items ? (
        <p className="text-sm text-on-surface-variant">{ar ? "جارٍ البحث في المخزون..." : "Checking stock..."}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((row) => (
            <div key={row.itemId} className="rounded-lg border border-outline-variant/40 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">{ar ? row.nameAr : row.nameEn}</p>
                <span className="text-xs text-on-surface-variant">
                  {ar ? `الكمية المطلوبة: ${row.quantity}` : `Quantity: ${row.quantity}`}
                </span>
              </div>
              {row.options.length === 0 ? (
                <p className="flex items-center gap-1.5 text-xs text-error">
                  <AlertTriangle className="h-4 w-4" />
                  {ar ? "هذا الصنف غير متوفر في مخزون صيدليتك." : "This item is not in your pharmacy's stock."}
                </p>
              ) : (
                <select
                  className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm"
                  value={choice[row.itemId] ?? ""}
                  onChange={(e) => setChoice((c) => ({ ...c, [row.itemId]: e.target.value }))}
                  aria-label={ar ? "سطر المخزون" : "Stock line"}
                >
                  <option value="">{ar ? "اختر من المخزون..." : "Choose stock line..."}</option>
                  {row.options.map((o) => (
                    <option key={o.id} value={o.id} disabled={!o.enough}>
                      {`${ar ? o.nameAr : o.nameEn} — ${ar ? "متاح" : "on hand"} ${o.quantity} • ${o.unitCost ?? 0} ${ar ? "ج.م" : "EGP"}`}
                      {o.batchNo ? ` • ${o.batchNo}` : ""}
                      {o.expiryDate ? ` • ${ar ? "ينتهي" : "exp"} ${o.expiryDate.slice(0, 10)}` : ""}
                      {!o.enough ? (ar ? " (الكمية غير كافية)" : " (not enough)") : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/40 pt-3">
            <p className="text-sm">
              {ar ? "إجمالي القيمة: " : "Total value: "}
              <span className="font-black">{total.toFixed(2)} {ar ? "ج.م" : "EGP"}</span>
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>
                {ar ? "إلغاء" : "Cancel"}
              </Button>
              <Button icon={<PackageCheck className="h-4 w-4" />} loading={busy} disabled={!complete} onClick={submit}>
                {ar ? "تأكيد الصرف" : "Confirm dispensing"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
