import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LevelBadge, RecommendationCard, day, fmt, pct } from "@/components/ai/AiBits";
import { TrendChart } from "@/components/ai/TrendChart";
import type { AiForecast, AiRecommendation } from "@/lib/data/service";

const strip = (s: string) => s.replace(/[\u2066\u2069]/g, "");

describe("AI center helpers", () => {
  it("keeps signs and dates readable inside Arabic text", () => {
    expect(strip(pct(79))).toBe("+79%");
    expect(strip(pct(-3.5))).toBe("-3.5%");
    expect(pct(5).startsWith("\u2066")).toBe(true);
    expect(strip(day("2026-12-11"))).toBe("2026-12-11");
    expect(day(null)).toBe("");
    expect(fmt(44048)).toBe("44,048");
  });

  it("labels levels in both languages", () => {
    render(<LevelBadge level="CRITICAL" ar />);
    expect(screen.getByText("حرج")).toBeTruthy();
    render(<LevelBadge level={null} ar={false} />);
    expect(screen.getByText("Normal")).toBeTruthy();
  });

  it("shows a recommendation with its actions", () => {
    const rec: AiRecommendation = {
      id: "r1", priority: "HIGH", category: "SUPPLY", horizon: "IMMEDIATE", target: "NATIONAL",
      titleAr: "توريد عاجل", titleEn: "Urgent procurement", rationaleAr: "يكفي 11 يوم", rationaleEn: "11 days",
      actionsAr: ["طلب توريد"], actionsEn: ["Order"], ownerAr: "هيئة الشراء", ownerEn: "Procurement",
      timeframeAr: "خلال أسبوع", timeframeEn: "Within a week",
    };
    render(<RecommendationCard rec={rec} ar />);
    expect(screen.getByText("توريد عاجل")).toBeTruthy();
    expect(screen.getByText("طلب توريد")).toBeTruthy();
  });

  it("draws the forecast chart", () => {
    const data: AiForecast = {
      governorate: null, syndrome: null,
      history: [{ date: "2026-12-17", actual: 10, expected: 9 }, { date: "2026-12-18", actual: 12, expected: 9 }],
      forecast: [{ date: "2026-12-19", mean: 11, lower: 8, upper: 15 }],
      summary: { lastWeek: 70, previousWeek: 60, nextWeekForecast: 75, nextWeekChangePct: 7 },
      accuracy: { wape: 0.05, intervalCoverage: 0.9, holdoutDays: 28 },
      dataNotice: { mode: "blended", synthetic: true, liveSignalsIncluded: 0, noticeAr: "", noticeEn: "", dataUntil: "2026-12-18" },
    };
    const { container } = render(<TrendChart data={data} ar />);
    expect(container.querySelectorAll("path").length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText("التوقع")).toBeTruthy();
  });
});
