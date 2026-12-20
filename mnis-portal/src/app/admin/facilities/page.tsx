"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Pencil, Plus, Power, RefreshCw } from "lucide-react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useApiError } from "@/lib/api/useApiError";
import { useCachedState } from "@/lib/hooks/useCachedState";
import { api, type FacilityInfo, type FacilityType } from "@/lib/data/service";
import { PageHeader } from "@/components/layout/PageHeader";
import { UnassignedRecordsCard } from "@/components/admin/UnassignedRecordsCard";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

const TYPES: { value: FacilityType; en: string; ar: string }[] = [
  { value: "HOSPITAL", en: "Hospital", ar: "مستشفى" },
  { value: "CLINIC", en: "Clinic", ar: "عيادة" },
  { value: "PHARMACY", en: "Pharmacy", ar: "صيدلية" },
  { value: "LAB", en: "Lab", ar: "معمل تحاليل" },
  { value: "RADIOLOGY", en: "Radiology", ar: "مركز أشعة" },
];

type Draft = {
  id?: string;
  type: FacilityType;
  nameEn: string;
  nameAr: string;
  governorate: string;
  city: string;
  addressAr: string;
  addressEn: string;
  phone: string;
};

const EMPTY: Draft = { type: "HOSPITAL", nameEn: "", nameAr: "", governorate: "", city: "", addressAr: "", addressEn: "", phone: "" };

/**
 * Admin directory of every facility that can receive referrals or prescriptions, with hospital
 * departments. Facilities are also created automatically when staff accounts are added.
 */
export default function AdminFacilitiesPage() {
  const { locale } = useLocale();
  const ar = locale === "ar";
  const { push } = useToast();
  const handleError = useApiError();
  const [items, setItems, fromCache] = useCachedState<FacilityInfo[]>("admin/facilities:items", []);
  const [loading, setLoading] = useState(!fromCache);
  const [typeFilter, setTypeFilter] = useState<FacilityType | "ALL">("ALL");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deptFor, setDeptFor] = useState<FacilityInfo | null>(null);
  const [dept, setDept] = useState({ nameEn: "", nameAr: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await api.listFacilityDirectory({ includeInactive: true }));
    } catch (e) {
      handleError(e);
    } finally {
      setLoading(false);
    }
  }, [setItems, handleError]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items.filter(
      (f) =>
        (typeFilter === "ALL" || f.type === typeFilter) &&
        (!term || [f.nameEn, f.nameAr, f.city, f.governorate].some((s) => (s ?? "").toLowerCase().includes(term)))
    );
  }, [items, typeFilter, q]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    try {
      const body = {
        nameEn: draft.nameEn.trim(),
        nameAr: draft.nameAr.trim(),
        governorate: draft.governorate.trim() || undefined,
        city: draft.city.trim() || undefined,
        addressAr: draft.addressAr.trim() || undefined,
        addressEn: draft.addressEn.trim() || undefined,
        phone: draft.phone.trim() || undefined,
      };
      if (draft.id) await api.updateFacility(draft.id, body as never);
      else await api.createFacility({ ...body, type: draft.type } as never);
      push("success", ar ? "تم حفظ المنشأة" : "Facility saved");
      setDraft(null);
      await load();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(f: FacilityInfo) {
    try {
      await api.updateFacility(f.id, { isActive: !f.isActive });
      push("success", f.isActive ? (ar ? "تم إيقاف المنشأة" : "Facility deactivated") : ar ? "تم تفعيل المنشأة" : "Facility activated");
      await load();
    } catch (e) {
      handleError(e);
    }
  }

  async function addDepartment() {
    if (!deptFor || !dept.nameEn.trim() || !dept.nameAr.trim()) return;
    setBusy(true);
    try {
      await api.addFacilityDepartment(deptFor.id, { nameEn: dept.nameEn.trim(), nameAr: dept.nameAr.trim() });
      setDept({ nameEn: "", nameAr: "" });
      const fresh = await api.listFacilityDirectory({ includeInactive: true });
      setItems(fresh);
      setDeptFor(fresh.find((x) => x.id === deptFor.id) ?? null);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  async function removeDepartment(id: string) {
    try {
      await api.updateFacilityDepartment(id, { isActive: false });
      const fresh = await api.listFacilityDirectory({ includeInactive: true });
      setItems(fresh);
      setDeptFor((cur) => (cur ? (fresh.find((x) => x.id === cur.id) ?? null) : null));
    } catch (e) {
      handleError(e);
    }
  }

  const field = "w-full rounded-lg border border-outline-variant/40 bg-surface-container-low px-3 py-2 text-sm";
  const typeLabel = (t: FacilityType) => TYPES.find((x) => x.value === t)?.[locale] ?? t;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={Building2}
        title={ar ? "المنشآت الطبية والأقسام" : "Facilities & Departments"}
        meta={
          ar
            ? "كل مستشفى ومعمل وصيدلية وعيادة تستقبل التحويلات والروشتات. تُنشأ تلقائياً أيضاً عند إضافة موظفين."
            : "Every hospital, lab, pharmacy and clinic that receives referrals and prescriptions. Also created automatically when staff are added."
        }
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setDraft({ ...EMPTY })}>
            {ar ? "منشأة جديدة" : "New facility"}
          </Button>
        }
      />

      <UnassignedRecordsCard ar={ar} facilities={items} />

      <div className="flex flex-wrap items-center gap-2">
        {(["ALL", ...TYPES.map((t) => t.value)] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTypeFilter(t)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${typeFilter === t ? "bg-primary text-on-primary" : "border border-outline-variant/40"}`}
          >
            {t === "ALL" ? (ar ? "الكل" : "All") : typeLabel(t)}
          </button>
        ))}
        <input className={`${field} max-w-xs`} placeholder={ar ? "بحث بالاسم أو المدينة" : "Search name or city"} value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="ghost" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
          {ar ? "تحديث" : "Refresh"}
        </Button>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <p className="p-8 text-center text-sm text-on-surface-variant">{ar ? "جاري التحميل..." : "Loading..."}</p>
        ) : shown.length === 0 ? (
          <p className="p-8 text-center text-sm text-on-surface-variant">{ar ? "لا توجد منشآت" : "No facilities"}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-container-low text-xs text-on-surface-variant">
                <tr>
                  <th className="p-3 text-start">{ar ? "المنشأة" : "Facility"}</th>
                  <th className="p-3 text-start">{ar ? "النوع" : "Type"}</th>
                  <th className="p-3 text-start">{ar ? "المكان" : "Location"}</th>
                  <th className="p-3 text-start">{ar ? "الموظفون" : "Staff"}</th>
                  <th className="p-3 text-start">{ar ? "الأقسام" : "Departments"}</th>
                  <th className="p-3 text-end">{ar ? "إجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {shown.map((f) => (
                  <tr key={f.id} className={f.isActive ? "" : "opacity-60"}>
                    <td className="p-3">
                      <div className="font-semibold">{ar ? f.nameAr : f.nameEn}</div>
                      <div className="text-xs text-on-surface-variant">{ar ? f.nameEn : f.nameAr}</div>
                      {!f.isActive && <Badge tone="error">{ar ? "موقوفة" : "Inactive"}</Badge>}
                    </td>
                    <td className="p-3"><Badge tone="secondary">{typeLabel(f.type)}</Badge></td>
                    <td className="p-3 text-xs">
                      {[f.city, f.governorate].filter(Boolean).join(" — ") || "—"}
                      {f.phone && <div dir="ltr" className="text-on-surface-variant">{f.phone}</div>}
                    </td>
                    <td className="p-3 text-xs">{f._count?.staff ?? 0}</td>
                    <td className="p-3 text-xs">
                      {f.type === "HOSPITAL" ? (
                        <button className="text-primary underline" onClick={() => setDeptFor(f)}>
                          {f.departments.length} {ar ? "قسم — إدارة" : "dept(s) — manage"}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="space-x-1 p-3 text-end rtl:space-x-reverse">
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() =>
                          setDraft({
                            id: f.id,
                            type: f.type,
                            nameEn: f.nameEn,
                            nameAr: f.nameAr,
                            governorate: f.governorate ?? "",
                            city: f.city ?? "",
                            addressAr: f.addressAr ?? "",
                            addressEn: f.addressEn ?? "",
                            phone: f.phone ?? "",
                          })
                        }
                      >
                        {ar ? "تعديل" : "Edit"}
                      </Button>
                      <Button size="sm" variant="ghost" icon={<Power className="h-3.5 w-3.5" />} onClick={() => void toggleActive(f)}>
                        {f.isActive ? (ar ? "إيقاف" : "Deactivate") : ar ? "تفعيل" : "Activate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? (ar ? "تعديل منشأة" : "Edit facility") : ar ? "منشأة جديدة" : "New facility"}>
        {draft && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs sm:col-span-2">
              {ar ? "النوع" : "Type"}
              <select className={field} value={draft.type} disabled={!!draft.id} onChange={(e) => setDraft({ ...draft, type: e.target.value as FacilityType })}>
                {TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t[locale]}</option>
                ))}
              </select>
            </label>
            {(
              [
                ["nameAr", ar ? "الاسم بالعربي" : "Name (Arabic)"],
                ["nameEn", ar ? "الاسم بالإنجليزي" : "Name (English)"],
                ["governorate", ar ? "المحافظة" : "Governorate"],
                ["city", ar ? "المدينة / الحي" : "City / district"],
                ["addressAr", ar ? "العنوان بالعربي" : "Address (Arabic)"],
                ["addressEn", ar ? "العنوان بالإنجليزي" : "Address (English)"],
                ["phone", ar ? "رقم التليفون" : "Phone"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="text-xs">
                {label}
                <input className={field} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              </label>
            ))}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button variant="outline" onClick={() => setDraft(null)}>{ar ? "إلغاء" : "Cancel"}</Button>
              <Button loading={busy} disabled={draft.nameAr.trim().length < 2 || draft.nameEn.trim().length < 2} onClick={() => void save()}>
                {ar ? "حفظ" : "Save"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!deptFor} onClose={() => setDeptFor(null)} title={deptFor ? `${ar ? "أقسام" : "Departments of"} ${ar ? deptFor.nameAr : deptFor.nameEn}` : ""}>
        {deptFor && (
          <div className="flex flex-col gap-3">
            {deptFor.departments.length === 0 ? (
              <p className="text-xs text-on-surface-variant">{ar ? "لا توجد أقسام بعد. يستطيع الأطباء التحويل للمستشفى عموماً." : "No departments yet. Doctors can still refer to the hospital in general."}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {deptFor.departments.map((d) => (
                  <li key={d.id} className="flex items-center justify-between rounded-lg border border-outline-variant/40 px-3 py-2 text-sm">
                    <span>{ar ? d.nameAr : d.nameEn} <span className="text-xs text-on-surface-variant">({ar ? d.nameEn : d.nameAr})</span></span>
                    <Button size="sm" variant="ghost" onClick={() => void removeDepartment(d.id)}>{ar ? "إزالة" : "Remove"}</Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <input className={field} placeholder={ar ? "اسم القسم بالعربي (مثال: القلب)" : "Name in Arabic"} value={dept.nameAr} onChange={(e) => setDept({ ...dept, nameAr: e.target.value })} />
              <input className={field} placeholder={ar ? "اسم القسم بالإنجليزي (Cardiology)" : "Name in English (Cardiology)"} value={dept.nameEn} onChange={(e) => setDept({ ...dept, nameEn: e.target.value })} />
            </div>
            <Button loading={busy} disabled={!dept.nameAr.trim() || !dept.nameEn.trim()} icon={<Plus className="h-4 w-4" />} onClick={() => void addDepartment()}>
              {ar ? "إضافة قسم" : "Add department"}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
