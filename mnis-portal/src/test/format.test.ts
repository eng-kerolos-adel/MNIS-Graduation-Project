import { describe, expect, it } from "vitest";
import { matchesPatientQuery, pick } from "@/lib/utils/format";
import { mapPatient } from "@/lib/data/service";

describe("patient search & mapping", () => {
  const patient = { fullName: { en: "Ahmed Ali", ar: "أحمد علي" }, mti: "MTI-77", nationalId: "29001011234567" };

  it.each(["ahmed", "أحمد", "mti-77", "2900101", ""])("matches %s", (q) => {
    expect(matchesPatientQuery(patient, q)).toBe(true);
  });

  it("matches extra identifiers and rejects unrelated text", () => {
    expect(matchesPatientQuery(patient, "T-104", "t-104")).toBe(true);
    expect(matchesPatientQuery(patient, "mona")).toBe(false);
    expect(matchesPatientQuery(null, "x")).toBe(false);
  });

  it("picks the locale and falls back between languages when mapping API rows", () => {
    expect(pick({ en: "Doctor", ar: "طبيب" }, "ar")).toBe("طبيب");
    const p = mapPatient({ mti: "M1", fullNameEn: "Sara", fullNameAr: null, sex: "FEMALE" });
    expect(p.fullName).toEqual({ en: "Sara", ar: "Sara" });
    expect(p.sex).toBe("female");
    expect(p.nationalId).toBe("");
  });
});
