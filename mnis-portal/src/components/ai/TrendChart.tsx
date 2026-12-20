"use client";

import { useMemo } from "react";
import type { AiForecast } from "@/lib/data/service";

/**
 * History (actual vs expected) and forecast (mean with its 95% band) in one small SVG chart.
 * No chart library: the portal ships as a static export and this keeps it light.
 */
export function TrendChart({ data, ar, height = 240 }: { data: AiForecast; ar: boolean; height?: number }) {
  const W = 760;
  const H = height;
  const pad = { l: 44, r: 12, t: 14, b: 26 };

  const geo = useMemo(() => {
    const hist = data.history;
    const fc = data.forecast;
    const n = hist.length + fc.length;
    const maxY = Math.max(1, ...hist.map((p) => Math.max(p.actual, p.expected)), ...fc.map((p) => p.upper)) * 1.08;
    const x = (i: number) => pad.l + (i / Math.max(1, n - 1)) * (W - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - v / maxY) * (H - pad.t - pad.b);
    const line = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
    const actual = line(hist.map((p, i) => [x(i), y(p.actual)]));
    const expected = line(hist.map((p, i) => [x(i), y(p.expected)]));
    const off = hist.length;
    const last = hist[hist.length - 1];
    const mean = line([[x(off - 1), y(last?.actual ?? 0)], ...fc.map((p, i) => [x(off + i), y(p.mean)] as [number, number])]);
    const band =
      line(fc.map((p, i) => [x(off + i), y(p.upper)])) +
      " " +
      fc
        .map((p, i) => [x(off + i), y(p.lower)] as [number, number])
        .reverse()
        .map(([a, b]) => `L${a.toFixed(1)},${b.toFixed(1)}`)
        .join(" ") +
      " Z";
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ v: Math.round(maxY * f), y: y(maxY * f) }));
    const labels = [0, Math.floor(hist.length / 2), hist.length - 1, n - 1].map((i) => ({
      x: x(i),
      text: (i < hist.length ? hist[i]?.date : fc[i - hist.length]?.date)?.slice(5) ?? "",
    }));
    return { actual, expected, mean, band, ticks, labels, todayX: x(off - 1) };
  }, [data, H, pad.b, pad.l, pad.r, pad.t]);

  return (
    <div className="w-full overflow-x-auto" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px]" role="img" aria-label={ar ? "رسم التوقع" : "Forecast chart"}>
        {geo.ticks.map((t) => (
          <g key={t.v}>
            <line x1={pad.l} x2={W - pad.r} y1={t.y} y2={t.y} stroke="currentColor" className="text-outline-variant/40" strokeWidth={1} />
            <text x={pad.l - 6} y={t.y + 4} textAnchor="end" className="fill-on-surface-variant text-[10px]">
              {t.v.toLocaleString()}
            </text>
          </g>
        ))}
        <path d={geo.band} className="fill-primary/15" />
        <path d={geo.expected} fill="none" stroke="currentColor" className="text-on-surface-variant" strokeWidth={1.5} strokeDasharray="4 4" />
        <path d={geo.actual} fill="none" stroke="currentColor" className="text-secondary" strokeWidth={2} />
        <path d={geo.mean} fill="none" stroke="currentColor" className="text-primary" strokeWidth={2.5} />
        <line x1={geo.todayX} x2={geo.todayX} y1={pad.t} y2={H - pad.b} stroke="currentColor" className="text-error/60" strokeDasharray="2 3" />
        {geo.labels.map((l, i) => (
          <text key={i} x={l.x} y={H - 8} textAnchor="middle" className="fill-on-surface-variant text-[10px]">
            {l.text}
          </text>
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-on-surface-variant" dir={ar ? "rtl" : "ltr"}>
        <Legend className="bg-secondary" label={ar ? "الفعلي" : "Actual"} />
        <Legend className="border-t-2 border-dashed border-on-surface-variant bg-transparent" label={ar ? "المعدل الطبيعي المتوقع" : "Expected normal"} />
        <Legend className="bg-primary" label={ar ? "التوقع" : "Forecast"} />
        <Legend className="bg-primary/20" label={ar ? "نطاق الثقة 95%" : "95% range"} />
      </div>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`inline-block h-2 w-5 rounded ${className}`} />
      {label}
    </span>
  );
}
