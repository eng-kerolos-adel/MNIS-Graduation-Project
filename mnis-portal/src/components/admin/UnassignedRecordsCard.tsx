"use client";

import { useCallback, useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { api, type FacilityInfo, type UnassignedSummary } from "@/lib/data/service";
import { useApiError } from "@/lib/api/useApiError";
import { useToast } from "@/lib/toast/ToastProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

/**
 * Records created before facilities owned their data (or whose owner could not be worked out),
 * e.g. beds from before any hospital existed. Until assigned they are visible only to national
 * roles; the admin assigns each kind to a facility of the right type.
 */
export function UnassignedRecordsCard({ ar, facilities, onAssigned }: { ar: boolean; facilities: FacilityInfo[]; onAssigned?: () => void }) {
  const handleError = useApiError();
  const { push } = useToast();
  const [summary, setSummary] = useState<UnassignedSummary | null>(null);
  const [target, setTarget] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api.getUnassignedRecords().then(setSummary).catch(handleError);
  }, [handleError]);

  useEffect(() => {
    load();
  }, [load]);

  if (!summary || (summary.records.length === 0 && summary.staffWithoutFacility === 0)) return null;

  async function assign(kind: string) {
    const facilityId = target[kind];
    if (!facilityId) return;
    setBusy(kind);
    try {
      const res = await api.assignRecords(facilityId, kind);
      push("success", ar ? `تم ربط ${res.assigned} سجل بالمنشأة` : `${res.assigned} record(s) assigned`);
      load();
      onAssigned?.();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="border-warning/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Inbox className="h-5 w-5 text-warning" />
          {ar ? "سجلات غير مرتبطة بمنشأة" : "Records not linked to a facility"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-xs text-on-surface-variant">
          {ar
            ? "بيانات قديمة لم يمكن تحديد صاحبها تلقائياً. لن يراها موظفو أي منشأة حتى تربطها بالمنشأة الصحيحة."
            : "Older data whose owner could not be determined automatically. No facility's staff see it until you assign it."}
        </p>
        {summary.records.map((r) => {
          const options = facilities.filter((f) => f.isActive && r.facilityTypes.includes(f.type));
          return (
            <div key={r.kind} className="flex flex-wrap items-center gap-2 rounded-lg border border-outline-variant/40 p-2">
              <span className="min-w-40 text-sm font-semibold">
                {ar ? r.labelAr : r.labelEn}: <span className="font-black">{r.count}</span>
              </span>
              <select
                className="h-9 flex-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 text-sm"
                value={target[r.kind] ?? ""}
                onChange={(e) => setTarget((t) => ({ ...t, [r.kind]: e.target.value }))}
                aria-label={ar ? "المنشأة" : "Facility"}
              >
                <option value="">
                  {options.length ? (ar ? "اختر المنشأة..." : "Choose facility...") : ar ? "لا توجد منشأة مناسبة بعد" : "No suitable facility yet"}
                </option>
                {options.map((f) => (
                  <option key={f.id} value={f.id}>
                    {ar ? f.nameAr : f.nameEn}
                  </option>
                ))}
              </select>
              <Button size="sm" disabled={!target[r.kind]} loading={busy === r.kind} onClick={() => assign(r.kind)}>
                {ar ? "ربط" : "Assign"}
              </Button>
            </div>
          );
        })}
        {summary.staffWithoutFacility > 0 && (
          <p className="text-xs text-warning">
            {ar
              ? `${summary.staffWithoutFacility} موظف غير مرتبط بمنشأة — عدّل موقعهم من صفحة المستخدمين.`
              : `${summary.staffWithoutFacility} staff account(s) are not linked to a facility — set it from the Users page.`}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
