import { describe, expect, it } from "vitest";
import { referralPlace, REFERRAL_STATUS_LABEL } from "@/components/referrals/ReferralDetails";
import { FACILITY_TYPES_FOR_TARGET } from "@/lib/data/service";

describe("referral display helpers", () => {
  it("names the facility and department in the chosen language", () => {
    const r = {
      targetFacility: { nameEn: "Cairo Heart Hospital", nameAr: "مستشفى القاهرة للقلب" },
      targetDepartment: { nameEn: "Cardiology", nameAr: "القلب" },
    };
    expect(referralPlace(r, true)).toBe("مستشفى القاهرة للقلب — القلب");
    expect(referralPlace(r, false)).toBe("Cairo Heart Hospital — Cardiology");
  });

  it("falls back to the free-text department of older referrals", () => {
    expect(referralPlace({ departmentAr: "الطوارئ", departmentEn: "ER" }, true)).toBe("الطوارئ");
    expect(referralPlace({ target: "LAB" }, false)).toBe("LAB");
  });

  it("has a label for every referral status", () => {
    for (const s of ["PENDING", "ACCEPTED", "IN_PROGRESS", "COMPLETED", "REJECTED", "CANCELLED"]) {
      expect(REFERRAL_STATUS_LABEL[s]?.ar).toBeTruthy();
      expect(REFERRAL_STATUS_LABEL[s]?.en).toBeTruthy();
    }
  });

  it("offers only facilities of the right function for each referral kind", () => {
    expect(FACILITY_TYPES_FOR_TARGET.LAB).toEqual(["LAB", "RADIOLOGY"]);
    expect(FACILITY_TYPES_FOR_TARGET.PHARMACY).toEqual(["PHARMACY"]);
  });
});
