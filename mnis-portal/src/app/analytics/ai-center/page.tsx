"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BedDouble,
  Bot,
  FileText,
  LineChart,
  Lightbulb,
  Pill,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useApiError } from "@/lib/api/useApiError";
import { useToast } from "@/lib/toast/ToastProvider";
import { useCachedState } from "@/lib/hooks/useCachedState";
import {
  api,
  type AiAlertsResponse,
  type AiAnswer,
  type AiForecast,
  type AiOverview,
  type AiRecommendation,
  type AiStatus,
  type AiWeeklyReport,
} from "@/lib/data/service";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { Tabs } from "@/components/ui/Tabs";
import { TrendChart } from "@/components/ai/TrendChart";
import { DataNotice, LevelBadge, RecommendationCard, day, fmt, pct } from "@/components/ai/AiBits";

type Tab = "warning" | "forecast" | "actions" | "ask" | "report";

export default function AiCenterPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const handleError = useApiError();
  const [tab, setTab] = useState<Tab>("warning");
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [overview, setOverview, cached] = useCachedState<AiOverview | null>("ai-center:overview", null);
  const [loading, setLoading] = useState(!cached);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [st, ov] = await Promise.all([api.getAiStatus().catch(() => null), api.getAiOverview()]);
      setStatus(st);
      setOverview(ov);
      setUnavailable(false);
    } catch (e) {
      setUnavailable(true);
      handleError(e);
    } finally {
      setLoading(false);
    }
  }, [handleError, setOverview]);

  useEffect(() => {
    void load();
  }, [load]);

  const llm = overview?.llm ?? status?.llm;
  const k = overview?.kpis;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={Sparkles}
        title={ar ? "مركز الذكاء الاصطناعي للوزارة" : "Ministry AI Center"}
        badge={ar ? "نموذج خاص بالوزارة" : "Ministry-owned model"}
        meta={
          llm ? (
            <span className="flex items-center gap-1.5 text-xs text-on-surface-variant">
              <Bot className="h-3.5 w-3.5" />
              {llm.available
                ? ar
                  ? `النموذج اللغوي المحلي يعمل (${llm.model})`
                  : `Local language model online (${llm.model})`
                : ar
                  ? "النموذج اللغوي غير متصل — الإجابات بالقواعد"
                  : "Language model offline — rules-based answers"}
            </span>
          ) : undefined
        }
        actions={
          <Button variant="outline" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={load} loading={loading}>
            {ar ? "تحديث" : "Refresh"}
          </Button>
        }
      />

      {unavailable && !overview ? (
        <Card className="p-6 text-center">
          <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-warning" />
          <p className="font-bold text-on-surface">
            {ar ? "خدمة الذكاء الاصطناعي غير متاحة الآن" : "The AI service is not available right now"}
          </p>
          <p className="mt-1 text-sm text-on-surface-variant">
            {ar
              ? "باقي صفحات التحليلات تعمل بشكل طبيعي. حاول مرة أخرى بعد قليل."
              : "All other analytics pages keep working. Try again shortly."}
          </p>
        </Card>
      ) : (
        <>
          <DataNotice notice={overview?.dataNotice} ar={ar} />

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              icon={AlertTriangle}
              tone="error"
              label={ar ? "إنذارات وبائية نشطة" : "Active outbreak alerts"}
              value={k ? k.alerts.CRITICAL + k.alerts.HIGH : "—"}
              sub={k ? (ar ? `${k.alerts.CRITICAL} حرج • ${k.alerts.WATCH} تحت المراقبة` : `${k.alerts.CRITICAL} critical • ${k.alerts.WATCH} watch`) : undefined}
            />
            <StatCard
              icon={Activity}
              tone="primary"
              label={ar ? "الإشارات الصحية (7 أيام)" : "Health signals (7 days)"}
              value={k ? fmt(k.signalsLast7d) : "—"}
              delta={k?.weekOverWeekPct}
              invertDelta
            />
            <StatCard
              icon={BedDouble}
              tone="warning"
              label={ar ? "إشغال الأسرة القومي" : "National bed occupancy"}
              value={k ? `${k.nationalBedOccupancyPct}%` : "—"}
              sub={k ? (ar ? `العناية المركزة ${k.nationalIcuOccupancyPct}%` : `ICU ${k.nationalIcuOccupancyPct}%`) : undefined}
            />
            <StatCard
              icon={ShieldCheck}
              tone="success"
              label={ar ? "دقة التوقع (آخر 28 يوم)" : "Forecast accuracy (last 28 days)"}
              value={overview ? `${overview.modelAccuracy.accuracyPct}%` : "—"}
              sub={ar ? "مقاسة على أيام لم يرها النموذج" : "Measured on days the model never saw"}
            />
          </div>

          <Tabs<Tab>
            active={tab}
            onChange={setTab}
            tabs={[
              { id: "warning", label: ar ? "الإنذار المبكر" : "Early warning", count: k ? k.alerts.CRITICAL + k.alerts.HIGH + k.alerts.WATCH : undefined },
              { id: "forecast", label: ar ? "التوقعات" : "Forecasts" },
              { id: "actions", label: ar ? "التوصيات" : "Recommendations" },
              { id: "ask", label: ar ? "اسأل المساعد" : "Ask the assistant" },
              { id: "report", label: ar ? "التقرير الأسبوعي" : "Weekly report" },
            ]}
          />

          {tab === "warning" && <WarningTab ar={ar} overview={overview} />}
          {tab === "forecast" && <ForecastTab ar={ar} overview={overview} />}
          {tab === "actions" && <ActionsTab ar={ar} />}
          {tab === "ask" && <AskTab ar={ar} />}
          {tab === "report" && <ReportTab ar={ar} />}
        </>
      )}
    </div>
  );
}

/* ---------------- Early warning ---------------- */
function WarningTab({ ar, overview }: { ar: boolean; overview: AiOverview | null }) {
  const handleError = useApiError();
  const [data, setData] = useCachedState<AiAlertsResponse | null>("ai-center:alerts", null);

  useEffect(() => {
    api.getAiAlerts().then(setData).catch(handleError);
  }, [handleError, setData]);

  const alerts = data?.alerts ?? overview?.alerts ?? [];
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-error" />
            {ar ? "إنذارات التفشي حسب المحافظة" : "Outbreak alerts by governorate"}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {alerts.length === 0 && (
            <p className="text-sm text-on-surface-variant">{ar ? "لا توجد إنذارات حالياً — كل المؤشرات في النطاق الطبيعي." : "No alerts — everything is within the normal range."}</p>
          )}
          {alerts.map((a) => (
            <div key={a.id} className="flex flex-col gap-1.5 rounded-lg border border-outline-variant/40 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <LevelBadge level={a.level} ar={ar} />
                  <span className="text-sm font-bold">{ar ? a.governorate.ar : a.governorate.en}</span>
                  <span className="text-sm text-on-surface-variant">— {ar ? a.syndrome.ar : a.syndrome.en}</span>
                </div>
                <p className="text-xs text-on-surface-variant">
                  {ar
                    ? `${fmt(a.observed7d)} حالة في 7 أيام مقابل ${fmt(a.expected7d)} متوقعة • التغير الأسبوعي ${pct(a.weekOverWeekPct)}${a.onset ? ` • بدأ حوالي ${day(a.onset)}` : ""}`
                    : `${fmt(a.observed7d)} cases in 7 days vs ${fmt(a.expected7d)} expected • week-over-week ${pct(a.weekOverWeekPct)}${a.onset ? ` • began ~${a.onset}` : ""}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3 text-end">
                <div>
                  <p className="text-lg font-black text-error">{pct(a.pctAboveExpected)}</p>
                  <p className="text-[10px] text-on-surface-variant">{ar ? "فوق المتوقع" : "above expected"}</p>
                </div>
                <div>
                  <p className="text-lg font-black text-on-surface">{a.zScore}</p>
                  <p className="text-[10px] text-on-surface-variant">{ar ? "مؤشر الانحراف" : "z-score"}</p>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Pill className="h-5 w-5 text-primary" />
              {ar ? "المخزون الدوائي (أيام التغطية)" : "Medicine stock (days of cover)"}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(data?.supply ?? []).map((d) => (
              <div key={d.key} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{ar ? d.ar : d.en}</span>
                <span className="flex items-center gap-2">
                  <span className="font-bold">{d.daysOfCover ?? "—"}</span>
                  {d.source === "live" && <Badge tone="primary">{ar ? "حقيقي" : "Real"}</Badge>}
                  <LevelBadge level={d.level} ar={ar} />
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BedDouble className="h-5 w-5 text-warning" />
              {ar ? "أعلى إشغال للمستشفيات" : "Highest hospital occupancy"}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(data?.capacity ?? []).slice(0, 6).map((r) => (
              <div key={r.governorate.code} className="flex items-center justify-between gap-2 text-sm">
                <span>{ar ? r.governorate.ar : r.governorate.en}</span>
                <span className="flex items-center gap-2">
                  <span className="font-bold">{r.bedOccupancyPct}%</span>
                  {r.projected14dPct != null && (
                    <span className="text-[11px] text-on-surface-variant">
                      {ar ? `← ${r.projected14dPct}% بعد 14 يوم` : `→ ${r.projected14dPct}% in 14d`}
                    </span>
                  )}
                  {r.source === "live" && <Badge tone="primary">{ar ? "حقيقي" : "Real"}</Badge>}
                  <LevelBadge level={r.level} ar={ar} />
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- Forecasts ---------------- */
function ForecastTab({ ar, overview }: { ar: boolean; overview: AiOverview | null }) {
  const handleError = useApiError();
  const [gov, setGov] = useState("");
  const [syn, setSyn] = useState("");
  const [data, setData] = useState<AiForecast | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setBusy(true);
    api
      .getAiForecast({ governorate: gov || undefined, syndrome: syn || undefined })
      .then((d) => alive && setData(d))
      .catch(handleError)
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [gov, syn, handleError]);

  const govs = [...(overview?.governorates ?? [])].sort((a, b) => (ar ? a.ar.localeCompare(b.ar, "ar") : a.en.localeCompare(b.en)));
  const syns = overview?.syndromeTrends ?? [];
  const select = "h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm";

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LineChart className="h-5 w-5 text-primary" />
            {ar ? "توقع الأسبوعين القادمين" : "Next two weeks forecast"}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <select className={select} value={gov} onChange={(e) => setGov(e.target.value)} aria-label={ar ? "المحافظة" : "Governorate"}>
              <option value="">{ar ? "كل الجمهورية" : "All of Egypt"}</option>
              {govs.map((g) => (
                <option key={g.code} value={g.code}>
                  {ar ? g.ar : g.en}
                </option>
              ))}
            </select>
            <select className={select} value={syn} onChange={(e) => setSyn(e.target.value)} aria-label={ar ? "المجموعة المرضية" : "Disease group"}>
              <option value="">{ar ? "كل الإشارات" : "All signals"}</option>
              {syns.map((s) => (
                <option key={s.key} value={s.key}>
                  {ar ? s.ar : s.en}
                </option>
              ))}
            </select>
          </div>
          {data ? (
            <div className={busy ? "opacity-60 transition" : "transition"}>
              <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Mini label={ar ? "الأسبوع الماضي" : "Last week"} value={fmt(data.summary.lastWeek)} />
                <Mini label={ar ? "توقع الأسبوع القادم" : "Next week (forecast)"} value={fmt(data.summary.nextWeekForecast)} />
                <Mini label={ar ? "التغير المتوقع" : "Expected change"} value={pct(data.summary.nextWeekChangePct)} />
                <Mini label={ar ? "دقة النموذج هنا" : "Model accuracy here"} value={`${Math.round((1 - data.accuracy.wape) * 100)}%`} />
              </div>
              <TrendChart data={data} ar={ar} />
            </div>
          ) : (
            <p className="text-sm text-on-surface-variant">{ar ? "جارٍ الحساب..." : "Computing..."}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{ar ? "اتجاه المجموعات المرضية على مستوى الجمهورية" : "National disease-group trends"}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-on-surface-variant">
              <tr className="text-start">
                <th className="p-2 text-start">{ar ? "المجموعة" : "Group"}</th>
                <th className="p-2 text-start">{ar ? "الأسبوع الماضي" : "Last week"}</th>
                <th className="p-2 text-start">{ar ? "أسبوعي" : "W/W"}</th>
                <th className="p-2 text-start">{ar ? "عن العام الماضي" : "Y/Y"}</th>
                <th className="p-2 text-start">{ar ? "توقع الأسبوع القادم" : "Next week"}</th>
              </tr>
            </thead>
            <tbody>
              {syns.map((s) => (
                <tr key={s.key} className="border-t border-outline-variant/30">
                  <td className="p-2 font-semibold">{ar ? s.ar : s.en}</td>
                  <td className="p-2">{fmt(s.lastWeek)}</td>
                  <td className="p-2">{pct(s.weekOverWeekPct)}</td>
                  <td className="p-2">{pct(s.yearOverYearPct)}</td>
                  <td className="p-2 font-bold">{fmt(s.nextWeekForecast)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-container-low p-3">
      <p className="text-[11px] text-on-surface-variant">{label}</p>
      <p className="text-lg font-black text-on-surface">{value}</p>
    </div>
  );
}

/* ---------------- Recommendations ---------------- */
function ActionsTab({ ar }: { ar: boolean }) {
  const handleError = useApiError();
  const [recs, setRecs] = useCachedState<AiRecommendation[] | null>("ai-center:recs", null);
  const [filter, setFilter] = useState<"ALL" | AiRecommendation["category"]>("ALL");

  useEffect(() => {
    api
      .getAiRecommendations()
      .then((r) => setRecs(r.recommendations))
      .catch(handleError);
  }, [handleError, setRecs]);

  const { push } = useToast();
  const list = (recs ?? []).filter((r) => filter === "ALL" || r.category === filter);

  async function followUp(rec: AiRecommendation, status: "OPEN" | "IN_PROGRESS" | "DONE" | "REJECTED") {
    try {
      await api.setRecommendationFollowUp(rec.id, status);
      setRecs((all) => (all ?? []).map((r) => (r.id === rec.id ? { ...r, followUp: { status } } : r)));
    } catch (e) {
      handleError(e);
    }
  }

  /** Turns a recommendation into a ministry directive pushed to hospitals, doctors and pharmacies. */
  async function broadcast(rec: AiRecommendation) {
    const ok = window.confirm(ar ? `إرسال هذا التوجيه لكل المنشآت؟

${rec.titleAr}` : `Send this directive to all facilities?

${rec.titleEn}`);
    if (!ok) return;
    try {
      await api.dispatchStrategicDirective({
        governorate: rec.target,
        severity: rec.priority === "CRITICAL" ? "CRITICAL" : "ELEVATED",
        titleAr: rec.titleAr,
        titleEn: rec.titleEn,
        messageAr: `${rec.rationaleAr} الإجراءات: ${rec.actionsAr.join("، ")}`.slice(0, 600),
        messageEn: `${rec.rationaleEn} Actions: ${rec.actionsEn.join("; ")}`.slice(0, 600),
      });
      push("success", ar ? "تم إرسال التوجيه للمنشآت" : "Directive sent to facilities");
    } catch (e) {
      handleError(e);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-warning" />
          {ar ? "توصيات استراتيجية مبنية على الأرقام" : "Evidence-based strategic recommendations"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Tabs<"ALL" | AiRecommendation["category"]>
          active={filter}
          onChange={setFilter}
          tabs={[
            { id: "ALL", label: ar ? "الكل" : "All", count: recs?.length },
            { id: "OUTBREAK", label: ar ? "احتواء تفشٍ" : "Outbreaks" },
            { id: "SUPPLY", label: ar ? "إمداد دوائي" : "Supply" },
            { id: "CAPACITY", label: ar ? "طاقة استيعابية" : "Capacity" },
            { id: "STRUCTURAL", label: ar ? "طويلة المدى" : "Long-term" },
          ]}
        />
        {recs === null && <p className="text-sm text-on-surface-variant">{ar ? "جارٍ التحميل..." : "Loading..."}</p>}
        {recs !== null && list.length === 0 && <p className="text-sm text-on-surface-variant">{ar ? "لا توجد توصيات في هذا القسم." : "Nothing in this section."}</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((r) => (
            <RecommendationCard key={r.id} rec={r} ar={ar} onFollowUp={(st) => followUp(r, st)} onBroadcast={() => broadcast(r)} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------------- Ask ---------------- */
function AskTab({ ar }: { ar: boolean }) {
  const handleError = useApiError();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useCachedState<AiAnswer[]>("ai-center:chat", []);
  const presets = ar
    ? ["إيه أخطر وضع وبائي في مصر النهارده؟", "إيه الوضع في أسيوط؟", "في نقص في الأدوية؟", "توقعات الإنفلونزا الأسبوع الجاي؟", "نعمل إيه في الدقهلية؟"]
    : ["What is the most serious situation today?", "What is happening in Asyut?", "Are any medicines running short?", "Influenza forecast for next week?"];

  async function ask(text?: string) {
    const question = (text ?? q).trim();
    if (question.length < 2 || busy) return;
    setBusy(true);
    try {
      const res = await api.askAi(question, ar ? "ar" : "en");
      setHistory((h) => [res, ...h].slice(0, 20));
      if (!text) setQ("");
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-primary" />
          {ar ? "اسأل مساعد الوزارة بالعربي" : "Ask the ministry assistant"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              disabled={busy}
              onClick={() => ask(p)}
              className="rounded-lg border border-primary/25 bg-surface-container-lowest px-2.5 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/10"
            >
              {p}
            </button>
          ))}
        </div>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <input
            value={q}
            maxLength={600}
            onChange={(e) => setQ(e.target.value)}
            placeholder={ar ? "اكتب سؤالك... مثلاً: هل مستشفيات أسوان تستحمل الأسبوعين الجايين؟" : "Type your question..."}
            className="h-11 flex-1 rounded-xl border border-primary/30 bg-surface-container-lowest px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
          <Button type="submit" loading={busy} icon={<Send className="h-4 w-4" />}>
            {ar ? "اسأل" : "Ask"}
          </Button>
        </form>
        {busy && (
          <p className="text-xs text-on-surface-variant">
            {ar ? "المساعد يحلل البيانات ويكتب الإجابة... قد يستغرق ذلك حتى دقيقة." : "The assistant is analysing... this can take up to a minute."}
          </p>
        )}
        {history.map((h, i) => (
          <div key={`${h.question}-${i}`} className="flex flex-col gap-2 rounded-lg border border-outline-variant/40 p-3">
            <p className="text-sm font-bold text-primary">{h.question}</p>
            <p className="whitespace-pre-line text-sm leading-7 text-on-surface">{h.answer}</p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-variant">
              <Badge tone={h.mode === "llm" ? "primary" : "neutral"}>
                {h.mode === "llm" ? (ar ? `صاغها النموذج المحلي (${h.model})` : `Written by local model (${h.model})`) : ar ? "إجابة مبنية على القواعد" : "Rules-based answer"}
              </Badge>
              {h.unverifiedNumbers.length > 0 && (
                <Badge tone="warning">
                  {ar ? `أرقام لم يتم التحقق منها: ${h.unverifiedNumbers.join("، ")}` : `Unverified numbers: ${h.unverifiedNumbers.join(", ")}`}
                </Badge>
              )}
              <details>
                <summary className="cursor-pointer">{ar ? `الحقائق المستخدمة (${h.facts.length})` : `Facts used (${h.facts.length})`}</summary>
                <ul className="mt-1 list-disc space-y-1 ps-5">
                  {h.facts.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </details>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/* ---------------- Weekly report ---------------- */
function ReportTab({ ar }: { ar: boolean }) {
  const handleError = useApiError();
  const [report, setReport] = useCachedState<AiWeeklyReport | null>("ai-center:report", null);
  const [busy, setBusy] = useState(!report);

  useEffect(() => {
    if (report) return;
    api
      .getAiWeeklyReport()
      .then(setReport)
      .catch(handleError)
      .finally(() => setBusy(false));
  }, [report, handleError, setReport]);

  if (busy || !report) {
    return (
      <Card className="p-6 text-sm text-on-surface-variant">
        {ar ? "جارٍ إعداد التقرير وصياغة الملخص التنفيذي..." : "Preparing the report and writing the executive summary..."}
      </Card>
    );
  }
  const k = report.kpis;
  return (
    <Card className="ai-report">
      <CardContent className="flex flex-col gap-5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="text-[11px] font-bold text-secondary">{ar ? "جمهورية مصر العربية • وزارة الصحة والسكان" : "Arab Republic of Egypt • Ministry of Health & Population"}</p>
            <h2 className="text-lg font-black text-primary">{ar ? report.titleAr : report.titleEn}</h2>
            <p className="text-xs text-on-surface-variant">
              {ar ? `الفترة من ${day(report.period.from)} إلى ${day(report.period.to)}` : `Period ${report.period.from} – ${report.period.to}`}
            </p>
          </div>
          <Button variant="outline" size="sm" className="print:hidden" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
            {ar ? "طباعة / حفظ PDF" : "Print / save PDF"}
          </Button>
        </div>

        <DataNotice notice={report.dataNotice} ar={ar} />

        <section>
          <h3 className="mb-2 flex items-center gap-2 font-bold">
            <FileText className="h-4 w-4" />
            {ar ? "الملخص التنفيذي" : "Executive summary"}
          </h3>
          <p className="whitespace-pre-line text-sm leading-7">{report.executiveSummary.text}</p>
          <p className="mt-1 text-[11px] text-on-surface-variant">
            {report.executiveSummary.mode === "llm"
              ? ar
                ? `صاغه النموذج اللغوي المحلي (${report.executiveSummary.model}) من أرقام التقرير`
                : `Written by the local model (${report.executiveSummary.model}) from the report's numbers`
              : ar
                ? "ملخص آلي مبني على القواعد"
                : "Rules-based summary"}
          </p>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Mini label={ar ? "الإشارات الصحية" : "Health signals"} value={`${fmt(k.signalsLast7d)} (${pct(k.weekOverWeekPct)})`} />
          <Mini label={ar ? "إنذارات حرجة / مرتفعة" : "Critical / high alerts"} value={`${k.alerts.CRITICAL} / ${k.alerts.HIGH}`} />
          <Mini label={ar ? "إشغال الأسرة" : "Bed occupancy"} value={`${k.nationalBedOccupancyPct}%`} />
          <Mini label={ar ? "أدوية في خطر" : "Medicines at risk"} value={String(k.drugsAtRisk)} />
        </section>

        <section>
          <h3 className="mb-2 font-bold">{ar ? "أهم الإنذارات" : "Top alerts"}</h3>
          <ul className="space-y-1 text-sm">
            {report.alerts.slice(0, 6).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2">
                <LevelBadge level={a.level} ar={ar} />
                {ar
                  ? `${a.syndrome.ar} في ${a.governorate.ar}: ${fmt(a.observed7d)} حالة (${pct(a.pctAboveExpected)} فوق المتوقع)`
                  : `${a.syndrome.en} in ${a.governorate.en}: ${fmt(a.observed7d)} cases (${pct(a.pctAboveExpected)} above expected)`}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 font-bold">{ar ? "القرارات المطلوبة" : "Decisions required"}</h3>
          <div className="grid gap-2 lg:grid-cols-2">
            {report.recommendations.slice(0, 6).map((r) => (
              <RecommendationCard key={r.id} rec={r} ar={ar} compact />
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 font-bold">{ar ? "المنهجية" : "Methodology"}</h3>
          <ul className="list-disc space-y-1 ps-5 text-xs text-on-surface-variant">
            {report.methodology.map((m) => (
              <li key={m}>{m}</li>
            ))}
            <li>
              {ar
                ? `دقة التوقع المقاسة: ${report.modelAccuracy.accuracyPct}% على آخر ${report.modelAccuracy.holdoutDays} يوم.`
                : `Measured forecast accuracy: ${report.modelAccuracy.accuracyPct}% over the last ${report.modelAccuracy.holdoutDays} days.`}
            </li>
          </ul>
        </section>
      </CardContent>
    </Card>
  );
}
