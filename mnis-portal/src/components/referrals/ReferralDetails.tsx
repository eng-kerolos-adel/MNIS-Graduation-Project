"use client";

import { useState } from "react";
import { CheckCircle2, Circle, FileText, FolderOpen, ShieldCheck, ShieldOff } from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useApiError } from "@/lib/api/useApiError";
import { api } from "@/lib/data/service";
import { formatDate, formatTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

/* eslint-disable @typescript-eslint/no-explicit-any */

export const REFERRAL_STATUS_LABEL: Record<string, { en: string; ar: string }> = {
  PENDING: { en: "Sent", ar: "مُرسلة" },
  ACCEPTED: { en: "Accepted", ar: "مقبولة" },
  IN_PROGRESS: { en: "In progress", ar: "جاري التنفيذ" },
  COMPLETED: { en: "Completed", ar: "مكتملة" },
  REJECTED: { en: "Declined", ar: "مرفوضة" },
  CANCELLED: { en: "Cancelled", ar: "ملغاة" },
};

const TONE: Record<string, "warning" | "secondary" | "primary" | "success" | "error" | "neutral"> = {
  PENDING: "warning",
  ACCEPTED: "secondary",
  IN_PROGRESS: "primary",
  COMPLETED: "success",
  REJECTED: "error",
  CANCELLED: "neutral",
};

export function ReferralStatusBadge({ status }: { status: string }) {
  const { locale } = useLocale();
  return <Badge tone={TONE[status] ?? "neutral"}>{REFERRAL_STATUS_LABEL[status]?.[locale] ?? status}</Badge>;
}

/** "Hospital — Department" in the current language, or the old free text for older referrals. */
export function referralPlace(r: any, ar: boolean): string {
  const f = r.targetFacility;
  const d = r.targetDepartment;
  if (f) return `${ar ? f.nameAr : f.nameEn}${d ? ` — ${ar ? d.nameAr : d.nameEn}` : ""}`;
  return (ar ? r.departmentAr : r.departmentEn) || r.target || "—";
}

export function ConsentBadge({ r }: { r: any }) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  if (r.consentRevokedAt)
    return (
      <Badge tone="error" icon={<ShieldOff className="h-3 w-3" />}>
        {ar ? "سحب المريض الموافقة" : "Consent withdrawn"}
      </Badge>
    );
  if (r.consentAt)
    return (
      <Badge tone="success" icon={<ShieldCheck className="h-3 w-3" />}>
        {ar ? "موافقة المريض" : "Patient consent"}
      </Badge>
    );
  return <Badge tone="neutral">{ar ? "بدون موافقة مسجلة" : "No consent on file"}</Badge>;
}

function Timeline({ r }: { r: any }) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const at = (v?: string | null) => (v ? `${formatDate(v, locale)} ${formatTime(v, locale)}` : null);
  const steps: { key: string; label: string; when: string | null; done: boolean }[] = [
    { key: "sent", label: ar ? "أُرسل التحويل" : "Referral sent", when: at(r.createdAt), done: true },
    { key: "acc", label: ar ? "قبلته المنشأة" : "Accepted", when: at(r.acceptedAt), done: !!r.acceptedAt },
    { key: "start", label: ar ? "بدأ التنفيذ" : "Started", when: at(r.startedAt), done: !!r.startedAt },
    { key: "done", label: ar ? "اكتمل والنتيجة أُرسلت" : "Completed, result sent", when: at(r.completedAt), done: !!r.completedAt },
  ];
  if (r.status === "REJECTED" || r.status === "CANCELLED") {
    steps.splice(1, steps.length - 1, {
      key: "end",
      label: REFERRAL_STATUS_LABEL[r.status]![locale],
      when: at(r.decidedAt ?? r.updatedAt),
      done: true,
    });
  }
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((s) => (
        <li key={s.key} className="flex items-center gap-2 text-xs">
          {s.done ? (
            <CheckCircle2 className="h-4 w-4 text-success" />
          ) : (
            <Circle className="h-4 w-4 text-outline-variant" />
          )}
          <span className={s.done ? "font-semibold text-on-surface" : "text-on-surface-variant"}>{s.label}</span>
          {s.when && <span className="text-on-surface-variant">— {s.when}</span>}
        </li>
      ))}
    </ol>
  );
}

/**
 * Full view of one referral: where it went, its timeline, consent, the result returned, and —
 * for the receiving facility while it is open and consented — the patient's file.
 */
export function ReferralDetailsModal({
  referral,
  onClose,
  allowPatientFile,
}: {
  referral: any | null;
  onClose: () => void;
  allowPatientFile?: boolean;
}) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const handleError = useApiError();
  const [file, setFile] = useState<any | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  if (!referral) return null;
  const r = referral;
  const open = ["PENDING", "ACCEPTED", "IN_PROGRESS"].includes(r.status);
  const canOpenFile = allowPatientFile && open && r.consentAt && !r.consentRevokedAt;

  async function openFile() {
    setLoadingFile(true);
    try {
      setFile(await api.getReferralPatientFile(r.id));
    } catch (e) {
      handleError(e);
    } finally {
      setLoadingFile(false);
    }
  }

  const resultText = ar ? r.resultSummaryAr || r.resultSummaryEn : r.resultSummaryEn || r.resultSummaryAr;
  const note = ar ? r.responseNoteAr || r.responseNoteEn : r.responseNoteEn || r.responseNoteAr;

  return (
    <Modal
      open
      onClose={() => {
        setFile(null);
        onClose();
      }}
      title={ar ? "تفاصيل التحويل" : "Referral details"}
      size="lg"
    >
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">{r.patient ? (ar ? r.patient.fullNameAr : r.patient.fullNameEn) : "—"}</span>
          {r.patient?.mti && <span className="font-mono text-xs text-primary">MTI: {r.patient.mti}</span>}
          <ReferralStatusBadge status={r.status} />
          <Badge tone={r.urgency === "CRITICAL" ? "error" : "neutral"}>{r.urgency}</Badge>
          <ConsentBadge r={r} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-outline-variant/40 p-3">
            <p className="text-xs text-on-surface-variant">{ar ? "المنشأة المستقبِلة" : "Receiving facility"}</p>
            <p className="font-semibold">{referralPlace(r, ar)}</p>
            {r.targetFacility && (r.targetFacility.addressAr || r.targetFacility.addressEn) && (
              <p className="text-xs text-on-surface-variant">
                {ar ? r.targetFacility.addressAr || r.targetFacility.addressEn : r.targetFacility.addressEn || r.targetFacility.addressAr}
              </p>
            )}
            {r.targetFacility?.phone && (
              <p className="text-xs text-on-surface-variant" dir="ltr">
                {r.targetFacility.phone}
              </p>
            )}
          </div>
          <div className="rounded-lg border border-outline-variant/40 p-3">
            <p className="text-xs text-on-surface-variant">{ar ? "الطبيب المحوِّل" : "Referring doctor"}</p>
            <p className="font-semibold">{r.sender ? (ar ? r.sender.fullNameAr : r.sender.fullNameEn) : "—"}</p>
            <p className="text-xs text-on-surface-variant">{ar ? r.reasonAr || r.clinicalNoteAr : r.reasonEn || r.clinicalNoteEn}</p>
            {r.testPanel && <p className="text-xs">{ar ? "التحليل: " : "Test: "}{r.testPanel}</p>}
          </div>
        </div>

        <Timeline r={r} />

        {(resultText || note) && (
          <div className="rounded-lg border border-success/40 bg-success-container/30 p-3">
            {resultText && (
              <>
                <p className="text-xs font-semibold text-on-surface-variant">{ar ? "النتيجة" : "Result"}</p>
                <p className="whitespace-pre-wrap">{resultText}</p>
              </>
            )}
            {note && <p className="mt-1 text-xs text-on-surface-variant">{note}</p>}
          </div>
        )}

        {canOpenFile && !file && (
          <Button variant="outline" loading={loadingFile} icon={<FolderOpen className="h-4 w-4" />} onClick={openFile}>
            {ar ? "فتح ملف المريض (بموافقته)" : "Open patient file (consented)"}
          </Button>
        )}
        {allowPatientFile && open && (!r.consentAt || r.consentRevokedAt) && (
          <p className="text-xs text-on-surface-variant">
            {ar ? "لا يمكن فتح ملف المريض بدون موافقته على هذا التحويل." : "The patient's file can't be opened without their consent for this referral."}
          </p>
        )}

        {file && <PatientFileView file={file} />}
      </div>
    </Modal>
  );
}

function PatientFileView({ file }: { file: any }) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const p = file.patient ?? {};
  const list = (v: any) => (Array.isArray(v) ? v.map((x: any) => (ar ? x.ar : x.en)).filter(Boolean).join("، ") : "");
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-outline-variant/40 p-3">
      <p className="flex items-center gap-2 font-semibold">
        <FileText className="h-4 w-4" />
        {ar ? "ملف المريض" : "Patient file"}
      </p>
      <div className="grid gap-1 text-xs sm:grid-cols-3">
        <span>{ar ? "فصيلة الدم" : "Blood type"}: <b>{p.bloodType ?? "—"}</b></span>
        <span>{ar ? "الحساسية" : "Allergies"}: <b>{list(p.allergies) || "—"}</b></span>
        <span>{ar ? "أمراض مزمنة" : "Chronic"}: <b>{list(p.chronicConditions) || "—"}</b></span>
      </div>
      <Section title={ar ? "الروشتات" : "Prescriptions"} empty={!file.prescriptions?.length}>
        {file.prescriptions?.map((rx: any) => (
          <li key={rx.id}>
            <b>{ar ? rx.diagnosisAr : rx.diagnosisEn}</b> — {rx.items?.map((i: any) => (ar ? i.nameAr : i.nameEn)).join("، ")}{" "}
            <span className="text-on-surface-variant">({formatDate(rx.createdAt, locale)})</span>
          </li>
        ))}
      </Section>
      <Section title={ar ? "التحاليل المعتمدة" : "Verified labs"} empty={!file.labs?.length}>
        {file.labs?.map((s: any) => (
          <li key={s.id}>
            <b>{ar ? s.panelAr : s.panelEn}</b>:{" "}
            {s.results?.map((x: any) => `${ar ? x.analyteAr ?? x.analyteEn : x.analyteEn} ${x.value ?? ""}${x.unit ? ` ${x.unit}` : ""}`).join("، ")}
          </li>
        ))}
      </Section>
      <Section title={ar ? "الزيارات" : "Visits"} empty={!file.visits?.length}>
        {file.visits?.map((v: any) => (
          <li key={v.id}>
            {formatDate(v.arrivedAt, locale)} — {ar ? v.complaintAr ?? v.reasonAr ?? "" : v.complaintEn ?? v.reasonEn ?? ""}
          </li>
        ))}
      </Section>
      <Section title={ar ? "المستندات المرفوعة" : "Uploaded documents"} empty={!file.documents?.length}>
        {file.documents?.map((d: any) => (
          <li key={d.id}>
            {d.label} <span className="text-on-surface-variant">({formatDate(d.createdAt, locale)})</span>
          </li>
        ))}
      </Section>
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty: boolean; children: React.ReactNode }) {
  const { locale } = useLocale();
  return (
    <div>
      <p className="text-xs font-semibold text-on-surface-variant">{title}</p>
      {empty ? (
        <p className="text-xs text-on-surface-variant">{locale === "ar" ? "لا يوجد" : "None"}</p>
      ) : (
        <ul className="list-inside list-disc text-xs">{children}</ul>
      )}
    </div>
  );
}
