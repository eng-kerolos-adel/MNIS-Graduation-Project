"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, MapPin, Phone, Search } from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { api, type FacilityInfo, type FacilityType } from "@/lib/data/service";
import { cn } from "@/lib/utils/cn";

const TYPE_LABEL: Record<FacilityType, { en: string; ar: string }> = {
  HOSPITAL: { en: "Hospital", ar: "مستشفى" },
  CLINIC: { en: "Clinic", ar: "عيادة" },
  PHARMACY: { en: "Pharmacy", ar: "صيدلية" },
  LAB: { en: "Lab", ar: "معمل تحاليل" },
  RADIOLOGY: { en: "Radiology", ar: "مركز أشعة" },
};

const directoryCache = new Map<string, Promise<FacilityInfo[]>>();

/** Loads the active facilities of the given types once per page session. */
function loadFacilities(types: FacilityType[]) {
  const key = [...types].sort().join(",");
  let p = directoryCache.get(key);
  if (!p) {
    p = Promise.all(types.map((type) => api.listFacilityDirectory({ type }))).then((lists) => lists.flat());
    p.catch(() => directoryCache.delete(key));
    directoryCache.set(key, p);
  }
  return p;
}

/**
 * Searchable picker for a specific receiving facility (hospital, lab, radiology center or pharmacy),
 * showing its city and address so the doctor sends the patient to the right place.
 */
export function FacilityPicker({
  types,
  value,
  onChange,
  label,
  required,
  className,
}: {
  types: FacilityType[];
  value: string;
  onChange: (facility: FacilityInfo | null) => void;
  label?: string;
  required?: boolean;
  className?: string;
}) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const [all, setAll] = useState<FacilityInfo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const typesKey = types.join(",");

  useEffect(() => {
    let alive = true;
    setAll(null);
    setFailed(false);
    loadFacilities(types)
      .then((list) => alive && setAll(list))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typesKey]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!all) return [];
    if (!term) return all;
    return all.filter((f) =>
      [f.nameEn, f.nameAr, f.city, f.district, f.governorate, f.addressAr, f.addressEn]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(term))
    );
  }, [all, q]);

  const selected = all?.find((f) => f.id === value) ?? null;
  const field =
    "w-full px-3 py-2 rounded-lg border border-outline-variant/40 bg-surface-container-low text-sm";

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label className="block text-xs text-on-surface-variant">
          {label}
          {required && <span className="text-error"> *</span>}
        </label>
      )}
      {all && all.length > 6 && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 h-4 w-4 text-on-surface-variant ltr:left-2.5 rtl:right-2.5" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={ar ? "ابحث بالاسم أو المدينة" : "Search by name or city"}
            className={cn(field, "ltr:pl-8 rtl:pr-8")}
          />
        </div>
      )}
      <select
        className={field}
        value={value}
        required={required}
        disabled={!all}
        onChange={(e) => onChange(all?.find((f) => f.id === e.target.value) ?? null)}
      >
        <option value="">
          {failed
            ? ar
              ? "تعذر تحميل المنشآت"
              : "Could not load facilities"
            : !all
              ? ar
                ? "جاري التحميل..."
                : "Loading..."
              : all.length === 0
                ? ar
                  ? "لا توجد منشآت مسجلة من هذا النوع"
                  : "No registered facilities of this type"
                : ar
                  ? "— اختر المنشأة —"
                  : "— Choose facility —"}
        </option>
        {filtered.map((f) => (
          <option key={f.id} value={f.id}>
            {(ar ? f.nameAr : f.nameEn) +
              (types.length > 1 ? ` (${TYPE_LABEL[f.type][locale]})` : "") +
              (f.city || f.governorate ? ` — ${f.city ?? f.governorate}` : "")}
          </option>
        ))}
      </select>
      {selected && (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-on-surface-variant">
          <span className="inline-flex items-center gap-1">
            <Building2 className="h-3 w-3" />
            {TYPE_LABEL[selected.type][locale]}
          </span>
          {(selected.addressAr || selected.addressEn) && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              {ar ? selected.addressAr || selected.addressEn : selected.addressEn || selected.addressAr}
            </span>
          )}
          {selected.phone && (
            <span className="inline-flex items-center gap-1" dir="ltr">
              <Phone className="h-3 w-3" />
              {selected.phone}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Lets the doctor pick a hospital department once a hospital is chosen (when it has any). */
export function DepartmentPicker({
  facility,
  value,
  onChange,
}: {
  facility: FacilityInfo | null;
  value: string;
  onChange: (departmentId: string) => void;
}) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  if (!facility || facility.departments.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="block text-xs text-on-surface-variant">{ar ? "القسم" : "Department"}</label>
      <select
        className="w-full px-3 py-2 rounded-lg border border-outline-variant/40 bg-surface-container-low text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{ar ? "— أي قسم / الاستقبال —" : "— Any department / reception —"}</option>
        {facility.departments.map((d) => (
          <option key={d.id} value={d.id}>
            {ar ? d.nameAr : d.nameEn}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The doctor confirms the patient agreed; required to send any referral. */
export function ConsentCheckbox({
  checked,
  onChange,
  facilityName,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  facilityName?: string;
}) {
  const { locale } = useLocale();
  const ar = locale === "ar";
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-xs",
        checked ? "border-success/40 bg-success-container/30" : "border-warning/40 bg-warning-container/30"
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="text-on-surface">
        {ar
          ? `أقرّ بأن المريض وافق على مشاركة ملفه الطبي مع ${facilityName || "المنشأة المستقبِلة"} لغرض هذا التحويل فقط. يستطيع المريض سحب موافقته من التطبيق قبل التنفيذ.`
          : `I confirm the patient agreed to share their medical file with ${facilityName || "the receiving facility"} for this referral only. The patient can withdraw consent from the app before it is carried out.`}
      </span>
    </label>
  );
}
