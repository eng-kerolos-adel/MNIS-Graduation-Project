"use client";

import { useState } from "react";
import { CheckCircle2, Eye, PlayCircle, Send, XCircle } from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useApiError } from "@/lib/api/useApiError";
import { api } from "@/lib/data/service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConsentBadge, ReferralDetailsModal, ReferralStatusBadge, referralPlace } from "./ReferralDetails";

/* eslint-disable @typescript-eslint/no-explicit-any */
const TITLES = {
  HOSPITAL: { en: "Referrals to this hospital", ar: "التحويلات الواردة لهذا المستشفى" },
  LAB: { en: "Referrals to this lab", ar: "التحويلات الواردة لهذا المعمل" },
  PHARMACY: { en: "Referrals to this pharmacy", ar: "التحويلات الواردة لهذه الصيدلية" },
} as const;

type Decision = { id: string; kind: "COMPLETED" | "REJECTED" } | null;

/**
 * Referrals addressed to the signed-in staff member's facility, with the whole lifecycle:
 * accept or decline → start → complete with a result that goes back to the doctor and patient.
 */
export function IncomingReferralsCard({
  targetType,
  referrals,
  onUpdated,
}: {
  targetType: "HOSPITAL" | "LAB" | "PHARMACY";
  referrals: any[];
  onUpdated: () => Promise<void> | void;
}) {
  const { locale } = useLocale();
  const { push } = useToast();
  const handleError = useApiError();
  const ar = locale === "ar";
  const [busyId, setBusyId] = useState<string | null>(null);
  const [details, setDetails] = useState<any | null>(null);
  const [decision, setDecision] = useState<Decision>(null);
  const [text, setText] = useState("");

  const active = referrals.filter(
    (r) =>
      (r.targetType === targetType || r.target === targetType) &&
      ["PENDING", "ACCEPTED", "IN_PROGRESS"].includes(r.status)
  );

  if (active.length === 0) return null;

  async function act(
    id: string,
    status: "ACCEPTED" | "REJECTED" | "IN_PROGRESS" | "COMPLETED",
    extra: Parameters<typeof api.actOnReferral>[2] = {}
  ) {
    setBusyId(id);
    try {
      await api.actOnReferral(id, status, extra);
      const msg: Record<string, [string, string]> = {
        ACCEPTED: ["تم قبول التحويل وإبلاغ الطبيب والمريض", "Referral accepted; doctor and patient notified"],
        IN_PROGRESS: ["تم تسجيل بدء التنفيذ", "Marked as in progress"],
        COMPLETED: ["تم إنهاء التحويل وإرسال النتيجة للطبيب والمريض", "Completed; result sent to doctor and patient"],
        REJECTED: ["تم رفض التحويل وإبلاغ الطبيب والمريض", "Referral declined; doctor and patient notified"],
      };
      push("success", ar ? msg[status]![0] : msg[status]![1]);
      setDecision(null);
      setText("");
      await onUpdated();
    } catch (e) {
      handleError(e);
    } finally {
      setBusyId(null);
    }
  }

  function submitDecision() {
    if (!decision || !text.trim()) return;
    if (decision.kind === "COMPLETED") {
      void act(decision.id, "COMPLETED", { resultSummaryAr: text.trim(), resultSummaryEn: text.trim() });
    } else {
      void act(decision.id, "REJECTED", { responseNoteAr: text.trim(), responseNoteEn: text.trim() });
    }
  }

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm text-primary">
          <Send className="h-4 w-4" />
          {TITLES[targetType][locale]} ({active.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {active.map((r) => (
          <div
            key={r.id}
            className="flex flex-col gap-2 rounded-lg border border-outline-variant/40 bg-surface-container-lowest p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-0.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-on-surface">
                  {r.patient ? (ar ? r.patient.fullNameAr : r.patient.fullNameEn) : "—"}
                </span>
                {r.patient?.mti && (
                  <span className="font-mono text-[11px] font-semibold text-primary">MTI: {r.patient.mti}</span>
                )}
                <Badge tone={r.urgency === "CRITICAL" ? "error" : "secondary"}>{r.urgency}</Badge>
                <ReferralStatusBadge status={r.status} />
                <ConsentBadge r={r} />
              </div>
              <p className="font-semibold text-on-surface">
                {targetType === "LAB" && r.testPanel
                  ? r.testPanel
                  : targetType === "PHARMACY"
                    ? (ar ? r.medicationAr : r.medicationEn) || (ar ? r.reasonAr : r.reasonEn)
                    : referralPlace(r, ar)}
              </p>
              <p className="text-on-surface-variant">
                {ar ? r.reasonAr || r.clinicalNoteAr : r.reasonEn || r.clinicalNoteEn}
                {r.sender && (
                  <>
                    {" "}
                    • {ar ? "من:" : "From:"} <strong>{ar ? r.sender.fullNameAr : r.sender.fullNameEn}</strong>
                    {(r.sender.facilityAr || r.sender.facilityEn) && ` (${ar ? r.sender.facilityAr || r.sender.facilityEn : r.sender.facilityEn})`}
                  </>
                )}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => setDetails(r)}>
                {ar ? "التفاصيل" : "Details"}
              </Button>
              {r.status === "PENDING" && (
                <Button size="sm" loading={busyId === r.id} onClick={() => void act(r.id, "ACCEPTED")}>
                  {ar ? "قبول" : "Accept"}
                </Button>
              )}
              {r.status === "ACCEPTED" && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyId === r.id}
                  icon={<PlayCircle className="h-3.5 w-3.5" />}
                  onClick={() => void act(r.id, "IN_PROGRESS")}
                >
                  {ar ? "بدء التنفيذ" : "Start"}
                </Button>
              )}
              {(r.status === "ACCEPTED" || r.status === "IN_PROGRESS") && (
                <Button
                  size="sm"
                  icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                  onClick={() => setDecision({ id: r.id, kind: "COMPLETED" })}
                >
                  {ar ? "إنهاء وإرسال النتيجة" : "Complete with result"}
                </Button>
              )}
              {(r.status === "PENDING" || r.status === "ACCEPTED") && (
                <Button
                  size="sm"
                  variant="outline"
                  icon={<XCircle className="h-3.5 w-3.5" />}
                  onClick={() => setDecision({ id: r.id, kind: "REJECTED" })}
                >
                  {ar ? "رفض" : "Decline"}
                </Button>
              )}
            </div>
          </div>
        ))}
      </CardContent>

      <ReferralDetailsModal referral={details} onClose={() => setDetails(null)} allowPatientFile />

      <Modal
        open={!!decision}
        onClose={() => {
          setDecision(null);
          setText("");
        }}
        title={
          decision?.kind === "COMPLETED"
            ? ar
              ? "إنهاء التحويل وإرسال النتيجة"
              : "Complete referral and send result"
            : ar
              ? "رفض التحويل"
              : "Decline referral"
        }
        size="md"
      >
        <div className="flex flex-col gap-3">
          <p className="text-xs text-on-surface-variant">
            {decision?.kind === "COMPLETED"
              ? ar
                ? "اكتب ملخص النتيجة أو ما تم. سيصل للطبيب المحوِّل ويُحفظ في ملف المريض (مشفّر)."
                : "Write a summary of the result or what was done. It goes to the referring doctor and the patient file (encrypted)."
              : ar
                ? "اكتب سبب الرفض. سيصل للطبيب والمريض."
                : "Write the reason. The doctor and the patient will be told."}
          </p>
          <textarea
            className="min-h-28 w-full rounded-lg border border-outline-variant/40 bg-surface-container-low p-3 text-sm"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={4000}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDecision(null)}>
              {ar ? "إلغاء" : "Cancel"}
            </Button>
            <Button disabled={!text.trim()} loading={!!decision && busyId === decision.id} onClick={submitDecision}>
              {ar ? "تأكيد" : "Confirm"}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
