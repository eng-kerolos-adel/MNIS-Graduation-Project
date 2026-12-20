"use client";

import { Badge } from "@/components/ui/Badge";
import type { AiDataNotice, AiLevel, AiRecommendation } from "@/lib/data/service";
import { Info } from "lucide-react";

const LEVEL_TONE = { CRITICAL: "error", HIGH: "warning", WATCH: "secondary", MEDIUM: "neutral" } as const;
const LEVEL_AR: Record<string, string> = { CRITICAL: "حرج", HIGH: "مرتفع", WATCH: "مراقبة", MEDIUM: "متوسط" };
const LEVEL_EN: Record<string, string> = { CRITICAL: "Critical", HIGH: "High", WATCH: "Watch", MEDIUM: "Medium" };

export function LevelBadge({ level, ar }: { level: AiLevel | "MEDIUM" | null; ar: boolean }) {
  if (!level) return <Badge tone="success">{ar ? "طبيعي" : "Normal"}</Badge>;
  return <Badge tone={LEVEL_TONE[level]}>{ar ? LEVEL_AR[level] : LEVEL_EN[level]}</Badge>;
}

export function DataNotice({ notice, ar }: { notice?: AiDataNotice; ar: boolean }) {
  if (!notice) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-container/40 px-3 py-2 text-xs text-on-surface">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      <span>
        {ar ? notice.noticeAr : notice.noticeEn}{" "}
        <span className="text-on-surface-variant">
          {ar ? `البيانات حتى ${day(notice.dataUntil)}` : `Data up to ${notice.dataUntil}`}
        </span>
      </span>
    </div>
  );
}

const CATEGORY_AR: Record<AiRecommendation["category"], string> = {
  OUTBREAK: "احتواء تفشٍ",
  SUPPLY: "إمداد دوائي",
  CAPACITY: "طاقة استيعابية",
  STRUCTURAL: "استراتيجي طويل المدى",
};
const CATEGORY_EN: Record<AiRecommendation["category"], string> = {
  OUTBREAK: "Outbreak",
  SUPPLY: "Supply",
  CAPACITY: "Capacity",
  STRUCTURAL: "Long-term",
};

const FOLLOW_UP: Record<string, { ar: string; en: string }> = {
  OPEN: { ar: "لم يُتخذ إجراء", en: "Not started" },
  IN_PROGRESS: { ar: "قيد التنفيذ", en: "In progress" },
  DONE: { ar: "تم التنفيذ", en: "Done" },
  REJECTED: { ar: "مرفوضة", en: "Rejected" },
};

export function RecommendationCard({
  rec,
  ar,
  compact = false,
  onFollowUp,
  onBroadcast,
}: {
  rec: AiRecommendation;
  ar: boolean;
  compact?: boolean;
  onFollowUp?: (status: "OPEN" | "IN_PROGRESS" | "DONE" | "REJECTED") => void;
  onBroadcast?: () => void;
}) {
  const actions = ar ? rec.actionsAr : rec.actionsEn;
  const status = rec.followUp?.status ?? "OPEN";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-outline-variant/40 bg-surface-container-lowest p-3">
      <div className="flex flex-wrap items-center gap-2">
        <LevelBadge level={rec.priority} ar={ar} />
        <Badge tone="neutral">{ar ? CATEGORY_AR[rec.category] : CATEGORY_EN[rec.category]}</Badge>
        <span className="text-[11px] text-on-surface-variant">
          {ar ? rec.timeframeAr : rec.timeframeEn} • {ar ? rec.ownerAr : rec.ownerEn}
        </span>
      </div>
      <p className="text-sm font-bold text-on-surface">{ar ? rec.titleAr : rec.titleEn}</p>
      <p className="text-xs text-on-surface-variant">{ar ? rec.rationaleAr : rec.rationaleEn}</p>
      {!compact && (
        <ul className="list-disc space-y-1 ps-5 text-xs text-on-surface">
          {actions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      {(onFollowUp || onBroadcast) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/30 pt-2">
          {onFollowUp && (
            <select
              value={status}
              onChange={(e) => onFollowUp(e.target.value as "OPEN" | "IN_PROGRESS" | "DONE" | "REJECTED")}
              aria-label={ar ? "حالة المتابعة" : "Follow-up status"}
              className="h-8 rounded-md border border-outline-variant bg-surface-container-lowest px-2 text-xs"
            >
              {Object.entries(FOLLOW_UP).map(([k, v]) => (
                <option key={k} value={k}>
                  {ar ? v.ar : v.en}
                </option>
              ))}
            </select>
          )}
          {onBroadcast && (
            <button type="button" onClick={onBroadcast} className="rounded-md border border-error/40 px-2 py-1 text-xs font-semibold text-error hover:bg-error/5">
              {ar ? "إرسال توجيه للمنشآت" : "Send directive to facilities"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Western digits everywhere, like the rest of the portal. Signed numbers and dates are wrapped in a
// left-to-right isolate so Arabic text does not move the sign ("+79%" not "79%+").
const LTR = (s: string) => `⁦${s}⁩`;

export function fmt(n: number) {
  return n.toLocaleString("en-US");
}

export function pct(n: number) {
  return LTR(`${n > 0 ? "+" : ""}${n.toLocaleString("en-US")}%`);
}

export function day(iso: string | null | undefined) {
  return iso ? LTR(iso) : "";
}
